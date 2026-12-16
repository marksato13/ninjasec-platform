from io import StringIO
import json
import os
from pathlib import Path
import runpy
from shutil import copyfile
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from app.plantillas.catalogo import STACKS


PACKAGE = Path(__file__).resolve().parents[2] / "plantillas-repo"
CHECKER = "comprobar_estructura.py"
CATALOG = "estructuras.json"


class RepositoryManifestTests(unittest.TestCase):
    def setUp(self):
        workspace = Path(self.enterContext(TemporaryDirectory(dir=PACKAGE)))
        self.root = workspace / "proyecto"
        self.root.mkdir()
        self.manifest = self.root / "ninjatech.json"
        self.package = self.root / "plantillas-repo"
        self.package.mkdir()
        for name in (CHECKER, CATALOG):
            copyfile(PACKAGE / name, self.package / name)

    def write_manifest(self, **changes):
        data = {"version": 1, "template": "api-fastapi", "omitted": []}
        self.manifest.write_text(json.dumps(data | changes), encoding="utf-8")

    def assert_check(self, code, message, *, ascii_output=False):
        args = ["-P" if ascii_output else "-I", "-S", "-X", "utf8"]
        env = dict(os.environ, PYTHONIOENCODING="ascii:strict") if ascii_output else None
        result = subprocess.run(
            [sys.executable, *args, str(self.package / CHECKER), str(self.root)],
            stdin=subprocess.DEVNULL, capture_output=True, encoding="utf-8",
            cwd=self.root.parent, env=env, timeout=10,
        )
        self.assertEqual(result.returncode, code, result.stdout + result.stderr)
        self.assertIn(message, result.stdout if code == 0 else result.stderr)

    def test_valid_manifest(self):
        self.write_manifest()
        for name in ("app", "tests"):
            (self.root / name).mkdir()
        self.assert_check(0, "Estructura correcta")

    def test_nested_project_root(self):
        self.write_manifest(
            root="equipo/api/",
            omitted=[{"path": "tests/", "reason": "Las pruebas se mantienen en app/pruebas/."}],
        )
        (self.root / "app").mkdir()
        self.assert_check(1, "equipo/api/app/: no existe")
        (self.root / "equipo/api/app/pruebas").mkdir(parents=True)
        self.assert_check(0, "Estructura correcta")

    def test_declared_root_must_exist_even_with_all_folders_omitted(self):
        self.write_manifest(
            template="web-estatica", root="web/",
            omitted=[{"path": "src/", "reason": "La web se entrega como HTML estático."}],
        )
        self.assert_check(1, "web/: no existe")

    def test_invalid_project_root(self):
        for root in ("../", "app/../../", "/api/", "C:/api/", "a\\b/", "./", "api", "", None, []):
            with self.subTest(root=root):
                self.write_manifest(root=root)
                self.assert_check(2, "ruta")

    def test_manifest_still_requires_omitted_and_rejects_unknown_fields(self):
        self.manifest.write_text('{"version": 1, "template": "api-fastapi"}', encoding="utf-8")
        self.assert_check(2, "debe contener version, template y omitted")
        self.write_manifest(extra="api/")
        self.assert_check(2, "debe contener version, template y omitted")

    def test_valid_manifest_with_ascii_output(self):
        self.write_manifest()
        for name in ("app", "tests"):
            (self.root / name).mkdir()
        self.assert_check(0, "Estructura correcta", ascii_output=True)

    def test_folder_name_is_case_sensitive(self):
        self.write_manifest()
        for name in ("APP", "tests"):
            (self.root / name).mkdir()
        self.assert_check(1, "app/: no existe")

    def test_missing_folders(self):
        self.write_manifest()
        (self.root / "app").touch()
        self.assert_check(1, "app/: no es una carpeta")
        self.assert_check(1, "tests/: no existe")

    def test_omitted_with_reason(self):
        copyfile(PACKAGE / "ninjatech.ejemplo.json", self.manifest)
        (self.root / "app" / "pruebas").mkdir(parents=True)
        self.assert_check(0, "presentes o justificadas")

    def test_omitted_without_reason(self):
        for item in ({"path": "tests/"}, {"path": "tests/", "reason": " \t"}):
            with self.subTest(item=item):
                self.write_manifest(omitted=[item])
                self.assert_check(2, "requiere un motivo")

    def test_omission_requires_five_letters_or_digits(self):
        (self.root / "app").mkdir()
        for reason in ("\u200b" * 5, "a b 1 2 !"):
            with self.subTest(reason=reason):
                self.write_manifest(omitted=[{"path": "tests/", "reason": reason}])
                self.assert_check(2, "requiere un motivo")
        self.write_manifest(omitted=[{"path": "tests/", "reason": "á ñ 1 2 3"}])
        self.assert_check(0, "presentes o justificadas")

    def test_broken_json(self):
        self.manifest.write_text("{", encoding="utf-8")
        self.assert_check(2, "JSON inválido")

    def test_missing_manifest(self):
        self.assert_check(2, "ninjatech.json")

    def test_unknown_template(self):
        self.write_manifest(template="desconocida")
        self.assert_check(2, "plantilla desconocida")

    def test_unknown_version(self):
        for version in (99, True, 1.0):
            with self.subTest(version=version):
                self.write_manifest(version=version)
                self.assert_check(2, "versión ausente o desconocida")

    def test_invalid_omitted_path(self):
        for path in ("../tests/", "docs/../tests/", "/tests/", "C:/tests/", "..\\tests/"):
            with self.subTest(path=path):
                self.write_manifest(omitted=[{"path": path, "reason": "No aplica."}])
                self.assert_check(2, "ruta de carpeta no permitida")

    def test_invalid_catalog_path(self):
        self.write_manifest()
        data = {"version": 1, "templates": {"api-fastapi": ["../fuera/"]}}
        (self.package / CATALOG).write_text(json.dumps(data), encoding="utf-8")
        self.assert_check(2, "ruta de carpeta no permitida")

    def test_invalid_unused_template(self):
        self.write_manifest()
        for name in ("app", "tests"):
            (self.root / name).mkdir()
        for paths in ('NaN', 'Infinity', '-Infinity', '["app/", "app/"]', '[42]', '["../fuera/"]'):
            with self.subTest(paths=paths):
                (self.package / CATALOG).write_text(
                    '{"version": 1, "templates": {"api-fastapi": ["app/", "tests/"], '
                    f'"otra": {paths}}}}}', encoding="utf-8",
                )
                self.assert_check(2, CATALOG)

    def test_json_size_limit_before_reading_either_file(self):
        self.write_manifest()
        (self.root / "app").mkdir()
        (self.root / "tests").mkdir()
        load_versioned = runpy.run_path(str(self.package / CHECKER))["load_versioned"]
        for path in (self.manifest, self.package / CATALOG):
            with self.subTest(path=path.name):
                limit = 256 * 1024
                content = path.read_bytes().ljust(limit, b" ")
                path.write_bytes(content)
                self.assert_check(0, "Estructura correcta")
                path.write_bytes(content + b" ")
                with patch.object(Path, "open", side_effect=AssertionError("se intentó leer el JSON")):
                    with self.assertRaisesRegex(ValueError, "256 KiB"):
                        load_versioned(path.parent, path.name)
                self.assert_check(2, f"{path.name}: supera el límite")
                path.write_bytes(content)

    def test_memory_error_is_reported_as_invalid_input(self):
        self.write_manifest()
        main = runpy.run_path(str(self.package / CHECKER))["main"]
        with (
            patch.object(sys, "argv", [CHECKER, str(self.root)]),
            patch.object(json, "loads", side_effect=MemoryError),
            patch.object(sys, "stderr", StringIO()) as stderr,
        ):
            self.assertEqual(main(), 2)
        self.assertIn("memoria", stderr.getvalue())

    def test_external_directory_link(self):
        self.write_manifest(template="nextjs-fastapi")
        for path in ("backend/app", "backend/tests", "frontend"):
            (self.root / path).mkdir(parents=True)
        outside = self.root.parent / "fuera"
        for name in ("adr", "prototipos"):
            (outside / name).mkdir(parents=True)
        link = self.root / "docs"
        if os.name == "nt":
            subprocess.run(
                ["cmd", "/c", "mklink", "/J", str(link), str(outside)],
                stdin=subprocess.DEVNULL, capture_output=True, check=True, timeout=10,
            )
        else:
            link.symlink_to(outside, target_is_directory=True)
        self.assert_check(1, "docs/adr/: no se permiten enlaces")
        self.write_manifest(root="docs/adr/")
        self.assert_check(1, "docs/adr/app/: no se permiten enlaces")

    def test_stages_accepted(self):
        for name in ("app", "tests"):
            (self.root / name).mkdir()
        self.write_manifest(etapas={"diagnostico": {"hito": "Descubrimiento"},
                                    "acompanamiento": {"hito": "Soporte"}})
        self.assert_check(0, "presentes o justificadas")

    def test_stages_rejected(self):
        casos = (
            ({"construccion": {"hito": "X"}}, "etapa desconocida"),
            ({"diagnostico": {"milestone": "X"}}, "etapas.diagnostico debe ser"),
            ({"diagnostico": {"hito": "X", "peso": 2}}, "etapas.diagnostico debe ser"),
            ({"diagnostico": {"hito": "   "}}, "etapas.diagnostico.hito"),
            ({"diagnostico": {"hito": 7}}, "etapas.diagnostico.hito"),
            ({"diagnostico": {"hito": "x" * 101}}, "etapas.diagnostico.hito"),
            (["diagnostico"], "etapas debe ser un objeto"),
        )
        for etapas, mensaje in casos:
            with self.subTest(etapas=etapas):
                self.write_manifest(etapas=etapas)
                self.assert_check(2, mensaje)

    def test_tasks_accepted(self):
        for name in ("app", "tests"):
            (self.root / name).mkdir()
        for tareas in ({"habilitadas": True, "ramas": {"44": "chore/44-piloto"}},
                       {"habilitadas": True, "etiqueta_en_curso": "En curso"},
                       {"habilitadas": True, "etiqueta_en_curso": " En revisión ", "ramas": {"5": "fix/5"}},
                       {"habilitadas": False}):
            with self.subTest(tareas=tareas):
                self.write_manifest(tareas=tareas)
                self.assert_check(0, "presentes o justificadas")

    def test_tasks_rejected(self):
        casos = (
            ("s\u00ed", "tareas debe ser un objeto"),
            ({"habilitadas": "s\u00ed"}, "tareas.habilitadas"),
            ({"ramas": {}}, "tareas debe contener habilitadas"),
            ({"habilitadas": True, "extra": 1}, "tareas debe contener habilitadas"),
            ({"habilitadas": True, "etiqueta_en_curso": ""}, "tareas.etiqueta_en_curso"),
            ({"habilitadas": True, "etiqueta_en_curso": "  "}, "tareas.etiqueta_en_curso"),
            ({"habilitadas": True, "etiqueta_en_curso": None}, "tareas.etiqueta_en_curso"),
            ({"habilitadas": True, "etiqueta_en_curso": False}, "tareas.etiqueta_en_curso"),
            ({"habilitadas": True, "ramas": []}, "tareas.ramas debe ser un objeto"),
            ({"habilitadas": True, "ramas": {"0": "r"}}, "issue positivo"),
            ({"habilitadas": True, "ramas": {"x": "r"}}, "issue positivo"),
            ({"habilitadas": True, "ramas": {"9": "  "}}, "texto no vac\u00edo"),
            ({"habilitadas": True, "ramas": {"9": "r" * 201}}, "texto no vac\u00edo"),
        )
        for tareas, mensaje in casos:
            with self.subTest(tareas=tareas):
                self.write_manifest(tareas=tareas)
                self.assert_check(2, mensaje)

    def test_tasks_and_stages_together(self):
        # El caso real de ninjasec-programacion-produccion: las dos claves a la vez.
        for name in ("app", "tests"):
            (self.root / name).mkdir()
        self.write_manifest(
            tareas={"habilitadas": True, "ramas": {"52": "chore/52-etapas-en-el-manifiesto"}},
            etapas={"implementacion": {"hito": "Desarrollo"}},
        )
        self.assert_check(0, "presentes o justificadas")


def test_py00_manifest_checks_the_three_code_directories():
    checker = runpy.run_path(str(PACKAGE / CHECKER))
    root = PACKAGE.parent.parent
    required = checker["required_folders"](root)
    assert set(required) == {"PY-MK/backend/app/", "PY-MK/backend/tests/", "PY-MK/frontend/"}
    assert checker["check_folders"](root, required) == 0


def test_export_matches_catalog():
    from scripts.generar_estructuras import render_catalog

    exported_bytes = (PACKAGE / CATALOG).read_bytes()
    assert render_catalog().encode("utf-8") == exported_bytes
    data = json.loads(exported_bytes)
    assert type(data["version"]) is int and data["version"] == 1
    assert set(data["templates"]) == {stack.code for stack in STACKS}
    for stack in STACKS:
        directories = [entry.path for entry in stack.folders if entry.path.endswith("/")]
        exported = data["templates"][stack.code]
        assert set(exported) <= set(directories), stack.code
        assert len(set(exported)) == len(exported), stack.code
        for entry in stack.folders:
            if entry.path in directories:
                assert (entry.path in exported) == entry.required, (stack.code, entry.path)

"""Comprueba las carpetas obligatorias de un repositorio."""

import argparse
import json
import os
from pathlib import Path
import re
import stat
import sys


MAX_JSON_BYTES = 256 * 1024
MAX_BRANCH_CHARS = 200


def folder_parts(path):
    if not isinstance(path, str) or not path.endswith("/"):
        raise ValueError("la ruta debe ser relativa, usar / y terminar en /")
    parts = path[:-1].split("/")
    if any(not re.fullmatch(r"[\w.-]+", part) or part.endswith(".") for part in parts):
        raise ValueError(f"ruta de carpeta no permitida: {path!r}")
    return parts


def entry_stat(root, parts):
    # Inspeccionar cada componente sin seguir enlaces, incluidas las uniones de Windows.
    for part in parts:
        with os.scandir(root) as entries:
            if not any(entry.name == part for entry in entries):
                raise FileNotFoundError(f"no existe una entrada con el nombre exacto {part!r}")
        root = root / part
        entry = root.lstat()
        if stat.S_ISLNK(entry.st_mode) or (
            getattr(entry, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
        ):
            raise ValueError("no se permiten enlaces ni puntos de reanálisis")
    return entry


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("hay claves JSON duplicadas")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError(f"constante no válida en JSON: {value}")


def load_versioned(root, name):
    try:
        entry = entry_stat(root, [name])
        if not stat.S_ISREG(entry.st_mode):
            raise ValueError("se esperaba un archivo regular")
        if entry.st_size > MAX_JSON_BYTES:
            raise ValueError("supera el límite de 256 KiB")
        with (root / name).open("rb") as stream:
            content = stream.read(MAX_JSON_BYTES + 1)
        if len(content) > MAX_JSON_BYTES:
            raise ValueError("supera el límite de 256 KiB")
        data = json.loads(
            content.decode("utf-8"), object_pairs_hook=unique_object, parse_constant=reject_constant,
        )
        version = data.get("version") if isinstance(data, dict) else None
        if type(version) is not int or version != 1:
            raise ValueError("versión ausente o desconocida (se esperaba el entero 1)")
    except json.JSONDecodeError as error:
        raise ValueError(f"{name}: JSON inválido en línea {error.lineno}, columna {error.colno}") from error
    except (OSError, ValueError, RecursionError) as error:
        raise ValueError(f"{name}: {error}") from error
    return data


STAGES = ("diagnostico", "planificacion", "implementacion", "transferencia", "acompanamiento")


def check_tasks(tasks):
    """Valida la activación de Mis tareas, su etiqueta y las ramas de los issues."""
    if not isinstance(tasks, dict):
        raise ValueError("tareas debe ser un objeto")
    if not set(tasks) <= {"habilitadas", "etiqueta_en_curso", "ramas"} or "habilitadas" not in tasks:
        raise ValueError("tareas debe contener habilitadas y, opcionalmente, etiqueta_en_curso y ramas")
    if type(tasks["habilitadas"]) is not bool:
        raise ValueError("tareas.habilitadas debe ser true o false")
    if "etiqueta_en_curso" in tasks:
        label = tasks["etiqueta_en_curso"]
        if not isinstance(label, str) or not label.strip():
            raise ValueError("tareas.etiqueta_en_curso debe ser un texto no vacío")
    branches = tasks.get("ramas", {})
    if not isinstance(branches, dict):
        raise ValueError("tareas.ramas debe ser un objeto")
    for issue, branch in branches.items():
        if not re.fullmatch(r"[1-9][0-9]*", issue):
            raise ValueError(f"tareas.ramas: {issue!r} no es un número de issue positivo")
        if not isinstance(branch, str) or not branch.strip() or len(branch) > MAX_BRANCH_CHARS:
            raise ValueError(
                f"tareas.ramas: la rama del issue {issue} debe ser un texto no vacío "
                f"de hasta {MAX_BRANCH_CHARS} caracteres"
            )


def check_stages(stages):
    """`etapas` dice qué hito de GitHub mide cada etapa: {"diagnostico": {"hito": "Descubrimiento"}}."""
    if not isinstance(stages, dict):
        raise ValueError("etapas debe ser un objeto")
    for key, value in stages.items():
        if key not in STAGES:
            raise ValueError(f"etapa desconocida: {key!r} (válidas: {', '.join(STAGES)})")
        if not isinstance(value, dict) or set(value) != {"hito"}:
            raise ValueError(f"etapas.{key} debe ser {{\"hito\": \"<título del hito>\"}}")
        title = value["hito"]
        if not isinstance(title, str) or not 1 <= len(title.strip()) <= 100:
            raise ValueError(f"etapas.{key}.hito debe ser un texto de 1 a 100 caracteres")


def required_folders(root):
    manifest = load_versioned(root, "ninjatech.json")
    keys = {"version", "template", "omitted"}
    if not keys <= set(manifest) <= keys | {"root", "tareas", "etapas"}:
        raise ValueError(
            "ninjatech.json debe contener version, template y omitted, y opcionalmente root, tareas y etapas"
        )
    if "tareas" in manifest:
        check_tasks(manifest["tareas"])
    check_stages(manifest.get("etapas", {}))
    templates = load_versioned(Path(__file__).resolve().parent, "estructuras.json").get("templates")
    if not isinstance(templates, dict):
        raise ValueError("estructuras.json: falta el mapa templates")
    template = manifest["template"]
    if not isinstance(template, str) or template not in templates:
        raise ValueError(f"plantilla desconocida: {template!r}")
    for code, paths in templates.items():
        try:
            if not isinstance(paths, list):
                raise ValueError("se esperaba una lista de carpetas")
            folders = {}
            for path in paths:
                parts = folder_parts(path)
                if path in folders:
                    raise ValueError(f"carpeta repetida: {path!r}")
                folders[path] = parts
        except ValueError as error:
            raise ValueError(f"estructuras.json: plantilla {code!r}: {error}") from error
        if code == template:
            required = folders

    omissions = manifest["omitted"]
    if not isinstance(omissions, list):
        raise ValueError("omitted debe ser una lista")
    for item in omissions:
        if not isinstance(item, dict) or "path" not in item:
            raise ValueError("cada omisión debe indicar una carpeta en path")
        path = item["path"]
        folder_parts(path)
        reason = item.get("reason")
        if not isinstance(reason, str) or sum(c.isalpha() or c.isdigit() for c in reason) < 5:
            raise ValueError(f"la omisión de {path!r} requiere un motivo con al menos cinco letras o cifras")
        if set(item) != {"path", "reason"}:
            raise ValueError("cada omisión debe contener solo path y reason")
        if path not in required:
            raise ValueError(f"carpeta omitida duplicada o no obligatoria: {path!r}")
        del required[path]
    if "root" in manifest:
        # Mantener todos los componentes para que entry_stat compruebe también los del prefijo.
        prefix = manifest["root"]
        prefix_parts = folder_parts(prefix)
        required = {prefix + path: prefix_parts + parts for path, parts in required.items()}
        if not required:
            required[prefix] = prefix_parts
    return required


def check_folders(root, required):
    missing = False
    for path, parts in required.items():
        try:
            if stat.S_ISDIR(entry_stat(root, parts).st_mode):
                continue
            detail = "no es una carpeta"
        except (FileNotFoundError, NotADirectoryError):
            detail = "no existe"
        except (OSError, ValueError) as error:
            detail = str(error)
        print(f"Falta la carpeta obligatoria {path}: {detail}.", file=sys.stderr)
        missing = True
    if missing:
        return 1
    print("Estructura correcta: todas las carpetas obligatorias presentes o justificadas.")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, metavar="RAÍZ", help="raíz del repositorio")
    args = parser.parse_args()
    try:
        root = args.root.resolve(strict=True)
        return check_folders(root, required_folders(root))
    except MemoryError:
        print("No se pudo validar el manifiesto: memoria insuficiente.", file=sys.stderr)
    except (OSError, RuntimeError, ValueError) as error:
        print(f"No se pudo validar el manifiesto: {error}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())

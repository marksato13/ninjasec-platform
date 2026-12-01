import pytest

from app.core.fases import CLAVES
from app.plantillas.catalogo import FLUJOS, STACKS, carpetas_pendientes, flujo, stack

ROLES = {"lider", "backend", "frontend", "qa", "devops", "seguridad", "redes", "cliente"}
RUTAS_PROYECTO = (
    "README.md",
    ".env.example",
    ".gitignore",
    "docker-compose.yml",
    "backend/Dockerfile",
    "backend/app/",
    "backend/tests/",
    "backend/requirements.txt",
    "docs/01-requisitos.md",
    "docs/02-preguntas.md",
    "docs/03-plan.md",
    "docs/adr/",
    "docs/prototipos/",
)


def test_codigos_de_plantilla_y_busqueda():
    stack_codes = {template.code for template in STACKS}
    flow_codes = {template.code for template in FLUJOS}
    assert stack_codes == {
        "nextjs-fastapi", "web-estatica", "automatizacion-n8n", "automatizacion-python",
        "api-fastapi", "infra-documentacion", "nube-terraform", "auditoria-27002",
        "vulnerabilidades",
    }
    assert flow_codes == {
        "dev-medida", "dev-automatizacion", "sec-diagnostico", "sec-cambio-produccion",
        "sec-auditoria", "nube-migracion", "entidad-publica",
    }
    assert len(stack_codes | flow_codes) == len(STACKS) + len(FLUJOS)
    assert all(stack(template.code) is template for template in STACKS)
    assert all(flujo(template.code) is template for template in FLUJOS)
    assert stack("desconocido") is None
    assert flujo("desconocido") is None


def test_rutas_fases_y_roles_de_cada_stack():
    for template in STACKS:
        paths = [folder.path for folder in template.folders]
        assert len(paths) == len(set(paths)), template.code
        for folder in template.folders:
            assert folder.phase in CLAVES, folder
            assert folder.roles and set(folder.roles) <= ROLES, folder
            assert folder.path and not folder.path.startswith("/"), folder
            assert "\\" not in folder.path and ".." not in folder.path.split("/"), folder


def test_pasos_ordenados_y_con_evidencia_por_flujo():
    for template in FLUJOS:
        codes = [step.code for step in template.steps]
        assert len(codes) == len(set(codes)), template.code
        assert all(step.phase in CLAVES for step in template.steps), template.code
        phases = [CLAVES.index(step.phase) for step in template.steps]
        assert phases == sorted(phases), template.code
        assert any(step.required for step in template.steps), template.code
        for step in template.steps:
            if step.required:
                assert step.closure_rule.strip() and step.evidence.strip(), step


def test_carpetas_pendientes_segun_fase_del_proyecto_real():
    assert carpetas_pendientes("nextjs-fastapi", RUTAS_PROYECTO, "diagnostico") == []
    assert carpetas_pendientes("nextjs-fastapi", RUTAS_PROYECTO, "planificacion") == []
    assert carpetas_pendientes("nextjs-fastapi", RUTAS_PROYECTO, "implementacion") == ["frontend/"]


def test_carpetas_pendientes_normaliza_rutas_y_deduce_carpetas_desde_archivos():
    files = [
        f"{path}subcarpeta/archivo.md" if path.endswith("/") else path
        for path in RUTAS_PROYECTO
    ]
    files.append("frontend-old/package.json")
    windows_paths = (path.replace("/", "\\") for path in files)
    assert carpetas_pendientes("nextjs-fastapi", windows_paths, "implementacion") == ["frontend/"]

    files.append("frontend/src/app/page.tsx")
    assert carpetas_pendientes("nextjs-fastapi", files, "transferencia") == []


def test_carpetas_pendientes_conserva_requisitos_de_fases_anteriores():
    paths = [path for path in RUTAS_PROYECTO if path != "docs/01-requisitos.md"]
    assert carpetas_pendientes("nextjs-fastapi", paths, "implementacion") == [
        "docs/01-requisitos.md",
        "frontend/",
    ]


def test_carpetas_pendientes_rechaza_stack_o_fase_desconocidos():
    with pytest.raises(ValueError, match="Stack desconocido"):
        carpetas_pendientes("desconocido", (), "diagnostico")
    with pytest.raises(ValueError, match="Fase desconocida"):
        carpetas_pendientes("nextjs-fastapi", (), "desconocida")

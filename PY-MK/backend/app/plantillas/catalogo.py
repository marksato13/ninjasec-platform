"""Estructuras de repositorio y pasos de trabajo por fase de proyecto."""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal

from app.core.fases import CLAVES

Family = Literal["dev", "sec"]
Formality = Literal["basica", "media", "alta"]


@dataclass(frozen=True)
class Carpeta:
    path: str
    purpose: str
    phase: str
    roles: tuple[str, ...]
    required: bool
    example: str | None


@dataclass(frozen=True)
class PlantillaStack:
    code: str
    version: int
    name: str
    family: Family
    summary: str
    stack: tuple[str, ...]
    when_to_use: str
    folders: tuple[Carpeta, ...]


@dataclass(frozen=True)
class Paso:
    code: str
    title: str
    phase: str
    required: bool
    closure_rule: str
    evidence: str


@dataclass(frozen=True)
class PlantillaFlujo:
    code: str
    version: int
    name: str
    family: Family
    formality: Formality
    summary: str
    steps: tuple[Paso, ...]


STACKS: tuple[PlantillaStack, ...] = (
    PlantillaStack(
        code="nextjs-fastapi",
        version=1,
        name="Sistema a medida con Next.js y FastAPI",
        family="dev",
        summary="Interfaz web, API y base de datos relacional.",
        stack=("Next.js", "TypeScript", "FastAPI", "PostgreSQL", "Docker Compose"),
        when_to_use="Sistemas con reglas de negocio, roles e interfaz propia.",
        folders=(
            Carpeta(
                "README.md", "Objetivo y guía de arranque.",
                "diagnostico", ("lider", "backend", "frontend"), True, None,
            ),
            Carpeta(
                ".gitignore", "Exclusiones de Git para secretos y archivos locales.",
                "diagnostico", ("backend", "frontend", "devops"), True, None,
            ),
            Carpeta(
                "docs/01-requisitos.md", "Necesidades, alcance y criterios de aceptación.",
                "diagnostico", ("lider", "qa", "cliente"), True, None,
            ),
            Carpeta(
                "docs/02-preguntas.md", "Preguntas y respuestas del levantamiento.",
                "diagnostico", ("lider", "cliente"), True, None,
            ),
            Carpeta(
                "docs/03-plan.md", "Hitos, prioridades y responsables.",
                "planificacion", ("lider", "qa", "cliente"), True, None,
            ),
            Carpeta(
                "docs/adr/", "Decisiones de arquitectura y sus motivos.",
                "planificacion", ("lider", "backend", "frontend", "devops"),
                True, "docs/adr/001-persistencia.md",
            ),
            Carpeta(
                "docs/prototipos/", "Bocetos y recorridos para validar con el cliente.",
                "planificacion", ("frontend", "qa", "cliente"),
                True, "docs/prototipos/flujo-principal.md",
            ),
            Carpeta(
                ".env.example", "Variables de entorno sin valores sensibles.",
                "implementacion", ("backend", "frontend", "devops"), True, None,
            ),
            Carpeta(
                "docker-compose.yml", "Servicios y dependencias del entorno local.",
                "implementacion", ("backend", "frontend", "devops"), True, None,
            ),
            Carpeta(
                "backend/Dockerfile", "Receta de construcción de la imagen de la API.",
                "implementacion", ("backend", "devops"), True, None,
            ),
            Carpeta(
                "backend/app/", "API y lógica de negocio.",
                "implementacion", ("backend",), True, "backend/app/main.py",
            ),
            Carpeta(
                "backend/tests/", "Pruebas de la API y de las reglas de negocio.",
                "implementacion", ("backend", "qa"), True, "backend/tests/test_api.py",
            ),
            Carpeta(
                "backend/requirements.txt", "Dependencias Python de la API.",
                "implementacion", ("backend", "devops"), True, None,
            ),
            Carpeta(
                "frontend/", "Interfaz web y consumo de la API.",
                "implementacion", ("frontend", "qa"), True, "frontend/package.json",
            ),
            Carpeta(
                "docs/manuales/", "Guías de uso y operación.",
                "transferencia", ("lider", "devops", "cliente"), False, "docs/manuales/operacion.md",
            ),
        ),
    ),
    PlantillaStack(
        code="web-estatica",
        version=1,
        name="Sitio web estático",
        family="dev",
        summary="Páginas y recursos servidos como archivos estáticos.",
        stack=("Astro", "HTML", "CSS"),
        when_to_use="Portafolios y sitios informativos con contenido público.",
        folders=(
            Carpeta(
                "README.md", "Objetivo y comandos de desarrollo y publicación.",
                "diagnostico", ("lider", "frontend"), True, None,
            ),
            Carpeta(
                "docs/contenidos.md", "Mapa del sitio y contenidos aprobados.",
                "planificacion", ("lider", "frontend", "cliente"), True, None,
            ),
            Carpeta(
                "src/", "Páginas, componentes y estilos.",
                "implementacion", ("frontend", "qa"), True, "src/pages/index.astro",
            ),
            Carpeta(
                "public/", "Recursos estáticos listos para publicar.",
                "implementacion", ("frontend",), False, "public/favicon.svg",
            ),
        ),
    ),
    PlantillaStack(
        code="automatizacion-n8n",
        version=1,
        name="Automatización con n8n",
        family="dev",
        summary="Flujos de integración versionados como exportaciones de n8n.",
        stack=("n8n", "JSON"),
        when_to_use="Procesos repetitivos que se pueden modelar con nodos e integraciones.",
        folders=(
            Carpeta(
                "README.md", "Objetivo y guía de importación.",
                "diagnostico", ("lider", "devops"), True, None,
            ),
            Carpeta(
                "docs/proceso.md", "Proceso manual, disparadores y resultado esperado.",
                "planificacion", ("lider", "qa", "cliente"), True, None,
            ),
            Carpeta(
                "workflows/", "Exportaciones de flujos sin credenciales ni valores sensibles.",
                "implementacion", ("backend", "devops"), True, "workflows/proceso.json",
            ),
            Carpeta(
                "tests/", "Entradas sintéticas y resultados esperados del piloto.",
                "implementacion", ("backend", "qa"), True, "tests/casos.md",
            ),
            Carpeta(
                "docs/operacion.md", "Activación, monitoreo y recuperación del flujo.",
                "transferencia", ("devops", "cliente"), True, None,
            ),
        ),
    ),
    PlantillaStack(
        code="automatizacion-python",
        version=1,
        name="Automatización con Python",
        family="dev",
        summary="Procesos programados con scripts versionados y verificables.",
        stack=("Python", "Programador de tareas"),
        when_to_use="Procesamiento repetitivo de archivos o integraciones con lógica propia.",
        folders=(
            Carpeta(
                "README.md", "Objetivo y modo de ejecución.",
                "diagnostico", ("lider", "backend"), True, None,
            ),
            Carpeta(
                "docs/proceso.md", "Entradas, salidas y criterios de comparación manual.",
                "planificacion", ("lider", "backend", "qa", "cliente"), True, None,
            ),
            Carpeta(
                "scripts/", "Tareas automatizadas y puntos de entrada.",
                "implementacion", ("backend", "devops"), True, "scripts/procesar.py",
            ),
            Carpeta(
                "tests/", "Pruebas con datos sintéticos para reintentos y fallos.",
                "implementacion", ("backend", "qa"), True, "tests/test_procesar.py",
            ),
            Carpeta(
                "requirements.txt", "Dependencias externas, si se usan.",
                "implementacion", ("backend", "devops"), False, None,
            ),
            Carpeta(
                "docs/operacion.md", "Programación, revisión de resultados y recuperación.",
                "transferencia", ("devops", "cliente"), True, None,
            ),
        ),
    ),
    PlantillaStack(
        code="api-fastapi",
        version=1,
        name="API con FastAPI",
        family="dev",
        summary="Servicio HTTP con contrato OpenAPI.",
        stack=("Python", "FastAPI", "OpenAPI"),
        when_to_use="Integraciones y servicios consumidos por otros sistemas.",
        folders=(
            Carpeta(
                "README.md", "Objetivo y guía de arranque de la API.",
                "diagnostico", ("lider", "backend"), True, None,
            ),
            Carpeta(
                "docs/contrato.md", "Operaciones, entradas, respuestas y errores esperados.",
                "planificacion", ("backend", "qa", "cliente"), True, None,
            ),
            Carpeta(
                "app/", "Rutas, esquemas y reglas de negocio.",
                "implementacion", ("backend",), True, "app/main.py",
            ),
            Carpeta(
                "tests/", "Pruebas del contrato y casos de error.",
                "implementacion", ("backend", "qa"), True, "tests/test_api.py",
            ),
            Carpeta(
                "requirements.txt", "Dependencias Python del servicio.",
                "implementacion", ("backend", "devops"), True, None,
            ),
            Carpeta(
                ".env.example", "Variables de configuración sin valores sensibles.",
                "implementacion", ("backend", "devops"), False, None,
            ),
        ),
    ),
    PlantillaStack(
        code="infra-documentacion",
        version=1,
        name="Documentación de redes y firewall",
        family="sec",
        summary="Inventario, diagramas y guías de operación.",
        stack=("Markdown", "Mermaid"),
        when_to_use="Levantamientos y diseños de infraestructura cuyo entregable es documental.",
        folders=(
            Carpeta(
                "README.md", "Alcance. Excluir credenciales y configuraciones con claves del repositorio.",
                "diagnostico", ("lider", "redes", "seguridad"), True, None,
            ),
            Carpeta(
                "inventario/", "Activos y segmentos con datos sensibles omitidos.",
                "diagnostico", ("redes", "seguridad"), True, "inventario/activos.md",
            ),
            Carpeta(
                "diagramas/", "Topología actual y diseño propuesto.",
                "diagnostico", ("redes", "seguridad"), True, "diagramas/topologia.mmd",
            ),
            Carpeta(
                "docs/matriz-reglas.md", "Flujos permitidos, justificación y responsable.",
                "planificacion", ("redes", "seguridad"), False, None,
            ),
            Carpeta(
                "docs/operacion.md", "Guía de operación y contactos por función.",
                "transferencia", ("redes", "cliente"), True, None,
            ),
        ),
    ),
    PlantillaStack(
        code="nube-terraform",
        version=1,
        name="Infraestructura AWS con Terraform",
        family="sec",
        summary="Infraestructura declarativa y documentación de operación para AWS.",
        stack=("Terraform", "AWS", "HCL"),
        when_to_use="Entornos AWS que requieren cambios revisables y repetibles.",
        folders=(
            Carpeta(
                "README.md", "Alcance. Excluir credenciales y configuraciones con claves del repositorio.",
                "diagnostico", ("lider", "devops", "seguridad"), True, None,
            ),
            Carpeta(
                "docs/arquitectura.md", "Diseño, límites por entorno y ubicación del estado remoto.",
                "planificacion", ("devops", "redes", "seguridad"), True, None,
            ),
            Carpeta(
                ".gitignore", "Exclusiones para estado, planes locales y variables sensibles.",
                "planificacion", ("devops", "seguridad"), True, None,
            ),
            Carpeta(
                "environments/", "Configuración declarativa por entorno sin valores sensibles.",
                "implementacion", ("devops", "seguridad"), True, "environments/pruebas/main.tf",
            ),
            Carpeta(
                "modules/", "Componentes compartidos de Terraform.",
                "implementacion", ("devops",), False, "modules/red/main.tf",
            ),
            Carpeta(
                "docs/operacion.md", "Revisión de cambios, recuperación y responsables.",
                "transferencia", ("devops", "cliente"), True, None,
            ),
        ),
    ),
    PlantillaStack(
        code="auditoria-27002",
        version=1,
        name="Auditoría de controles ISO/IEC 27002",
        family="sec",
        summary="Matriz de controles, evidencias revisadas y hallazgos.",
        stack=("ISO/IEC 27002", "Markdown", "CSV"),
        when_to_use="Revisiones de controles de seguridad frente a criterios acordados.",
        folders=(
            Carpeta(
                "README.md", "Alcance. Excluir credenciales y configuraciones con claves del repositorio.",
                "diagnostico", ("lider", "seguridad"), True, None,
            ),
            Carpeta(
                "controles/", "Controles aplicables, criterios y responsables.",
                "planificacion", ("seguridad", "cliente"), True, "controles/matriz.csv",
            ),
            Carpeta(
                "evidencias/", "Índice de evidencias y extractos sin datos sensibles.",
                "implementacion", ("seguridad", "qa"), True, "evidencias/indice.md",
            ),
            Carpeta(
                "hallazgos/", "Brechas por control, incluyendo el resultado si no se detectan.",
                "implementacion", ("seguridad", "qa"), True, "hallazgos/registro.md",
            ),
            Carpeta(
                "docs/informe.md", "Resultados y acciones priorizadas.",
                "transferencia", ("lider", "seguridad", "cliente"), True, None,
            ),
        ),
    ),
    PlantillaStack(
        code="vulnerabilidades",
        version=1,
        name="Evaluación de vulnerabilidades",
        family="sec",
        summary="Hallazgos priorizados por exposición, impacto y criticidad del activo.",
        stack=("Markdown", "CSV", "CVSS"),
        when_to_use="Revisión y priorización defensiva de hallazgos dentro del alcance autorizado.",
        folders=(
            Carpeta(
                "README.md", "Alcance. Excluir credenciales y configuraciones con claves del repositorio.",
                "diagnostico", ("lider", "seguridad"), True, None,
            ),
            Carpeta(
                "docs/alcance.md", "Activos aprobados, exclusiones y referencia a la autorización.",
                "planificacion", ("lider", "seguridad", "cliente"), True, None,
            ),
            Carpeta(
                "evidencias/", "Referencias y extractos depurados de hallazgos.",
                "implementacion", ("seguridad", "qa"), True, "evidencias/indice.md",
            ),
            Carpeta(
                "hallazgos/", "Registro de severidad, impacto y correcciones propuestas.",
                "implementacion", ("seguridad", "redes"), True, "hallazgos/registro.csv",
            ),
            Carpeta(
                "docs/informe-priorizado.md", "Orden de atención, responsables y seguimiento.",
                "transferencia", ("lider", "seguridad", "cliente"), True, None,
            ),
        ),
    ),
)


FLUJOS: tuple[PlantillaFlujo, ...] = (
    PlantillaFlujo(
        code="dev-medida",
        version=1,
        name="Desarrollo a medida",
        family="dev",
        formality="media",
        summary="Desarrollo por incrementos con validación del cliente.",
        steps=(
            Paso(
                "levantamiento", "Levantar necesidades", "diagnostico", True,
                "El cliente confirma el problema, las prioridades y el resultado esperado.",
                "Resumen de levantamiento confirmado.",
            ),
            Paso(
                "requisitos", "Aprobar requisitos", "planificacion", True,
                "El cliente aprueba el alcance y los criterios de aceptación de la versión acordada.",
                "Requisitos versionados y aprobación registrada.",
            ),
            Paso(
                "prototipo", "Validar el prototipo", "planificacion", True,
                "El cliente valida los recorridos principales y el equipo registra las observaciones.",
                "Prototipo y acta de revisión.",
            ),
            Paso(
                "incrementos", "Entregar incrementos", "implementacion", True,
                "Cada incremento pasa revisión en su rama y QA verifica los criterios acordados.",
                "Pull requests revisados, resultados de pruebas y actas de demo.",
            ),
            Paso(
                "aceptacion", "Validar la aceptación", "implementacion", True,
                "El cliente aprueba los casos de aceptación y deja por escrito cualquier excepción.",
                "Resultados de UAT y aprobación del cliente.",
            ),
            Paso(
                "entrega", "Formalizar la entrega", "transferencia", True,
                "El cliente confirma la recepción de la versión y los manuales acordados.",
                "Acta de conformidad y registro de la versión entregada.",
            ),
            Paso(
                "soporte", "Registrar el soporte acordado", "acompanamiento", False,
                "Las incidencias del periodo acordado tienen estado y resolución o siguiente acción.",
                "Registro de incidencias del periodo.",
            ),
        ),
    ),
    PlantillaFlujo(
        code="dev-automatizacion",
        version=1,
        name="Automatización de procesos",
        family="dev",
        formality="basica",
        summary="Piloto de automatización medido contra el proceso manual.",
        steps=(
            Paso(
                "levantamiento", "Documentar el proceso manual", "diagnostico", True,
                "El responsable valida los pasos, excepciones y métricas del proceso manual.",
                "Mapa del proceso y medición de referencia.",
            ),
            Paso(
                "piloto", "Validar el piloto", "implementacion", True,
                "El piloto supera los casos acordados, incluidos los fallos y reintentos.",
                "Resultados del piloto con datos sintéticos o anonimizados.",
            ),
            Paso(
                "comparacion", "Comparar con el proceso manual", "implementacion", True,
                "El responsable acepta la comparación de tiempos, errores y resultados para los mismos casos.",
                "Comparativo y decisión del responsable.",
            ),
            Paso(
                "entrega", "Transferir la automatización", "transferencia", True,
                "El responsable ejecuta el flujo y demuestra que puede revisar fallos con la guía.",
                "Guía de operación y registro de entrega.",
            ),
        ),
    ),
    PlantillaFlujo(
        code="sec-diagnostico",
        version=1,
        name="Diagnóstico de seguridad",
        family="sec",
        formality="media",
        summary="Revisión de solo lectura dentro de un alcance autorizado.",
        steps=(
            Paso(
                "autorizacion", "Acordar alcance y autorización escrita", "diagnostico", True,
                "El cliente autoriza por escrito los activos, límites y actividades de solo lectura.",
                "Alcance y autorización fechada.",
            ),
            Paso(
                "levantamiento", "Levantar información de solo lectura", "diagnostico", True,
                "El registro documenta la información recabada, los activos cubiertos y las limitaciones.",
                "Bitácora de revisión y referencias a evidencias depuradas.",
            ),
            Paso(
                "informe", "Preparar el informe", "transferencia", True,
                "El informe vincula cada hallazgo con evidencia, impacto y prioridad.",
                "Informe revisado.",
            ),
            Paso(
                "presentacion", "Presentar resultados", "transferencia", True,
                "El cliente recibe el informe y quedan registradas las preguntas y acciones acordadas.",
                "Acta de presentación.",
            ),
        ),
    ),
    PlantillaFlujo(
        code="sec-cambio-produccion",
        version=1,
        name="Cambio de seguridad en producción",
        family="sec",
        formality="alta",
        summary="Cambio controlado con pruebas, reversión y seguimiento.",
        steps=(
            Paso(
                "diseno", "Diseñar el cambio", "planificacion", True,
                "El diseño revisado define impacto, verificaciones, respaldo y criterios de reversión.",
                "Plan de cambio revisado.",
            ),
            Paso(
                "prueba", "Probar el cambio y la reversión", "planificacion", True,
                "El entorno de prueba cumple los criterios del cambio y de su reversión.",
                "Resultados de pruebas de cambio y reversión.",
            ),
            Paso(
                "ventana", "Autorizar la ventana de cambio", "planificacion", True,
                "El cliente aprueba por escrito el alcance, horario y responsables de la ventana.",
                "Ventana autorizada.",
            ),
            Paso(
                "ejecucion", "Ejecutar el cambio autorizado", "implementacion", True,
                "La bitácora registra el respaldo verificado, el resultado de los controles y cualquier reversión.",
                "Bitácora de ejecución y resultados de las verificaciones.",
            ),
            Paso(
                "estabilizacion", "Verificar la estabilidad", "implementacion", True,
                "Las mediciones cumplen los umbrales durante el periodo de observación acordado.",
                "Registro de monitoreo e incidencias.",
            ),
            Paso(
                "transferencia", "Transferir la operación", "transferencia", True,
                "El equipo receptor valida la guía actualizada y confirma quién atiende las incidencias.",
                "Guía de operación y acta de transferencia.",
            ),
        ),
    ),
    PlantillaFlujo(
        code="sec-auditoria",
        version=1,
        name="Auditoría de seguridad",
        family="sec",
        formality="alta",
        summary="Evaluación trazable contra criterios de auditoría acordados.",
        steps=(
            Paso(
                "alcance", "Autorizar el alcance de auditoría", "diagnostico", True,
                "El responsable aprueba por escrito los procesos, criterios y límites de acceso.",
                "Alcance y autorización fechada.",
            ),
            Paso(
                "plan", "Acordar el plan de auditoría", "planificacion", True,
                "El plan aprobado vincula cada criterio aplicable con su método de verificación y muestra.",
                "Plan y matriz de controles.",
            ),
            Paso(
                "evidencias", "Evaluar y documentar hallazgos", "implementacion", True,
                "Cada control evaluado tiene un resultado trazable a evidencia revisada.",
                "Matriz de evaluación e índice de evidencias depuradas.",
            ),
            Paso(
                "informe", "Comunicar los resultados", "transferencia", True,
                "El informe entregado recoge los hallazgos, sus límites y las respuestas registradas.",
                "Informe final y constancia de presentación.",
            ),
            Paso(
                "seguimiento", "Revisar acciones correctivas", "acompanamiento", False,
                "Cada acción revisada tiene estado actualizado y evidencia o fecha de revisión.",
                "Registro de seguimiento.",
            ),
        ),
    ),
    PlantillaFlujo(
        code="nube-migracion",
        version=1,
        name="Migración a la nube",
        family="sec",
        formality="alta",
        summary="Traslado por etapas con verificación de datos y continuidad.",
        steps=(
            Paso(
                "inventario", "Levantar cargas y dependencias", "diagnostico", True,
                "Los responsables confirman cargas, dependencias y requisitos de continuidad.",
                "Inventario validado.",
            ),
            Paso(
                "plan", "Aprobar el plan de migración", "planificacion", True,
                "El plan aprobado fija etapas, ventana de corte y criterios de aceptación y reversión.",
                "Plan aprobado y registro de la ventana.",
            ),
            Paso(
                "piloto", "Validar una migración piloto", "implementacion", True,
                "El piloto verifica integridad de datos, flujos críticos y recuperación según el plan.",
                "Resultados del piloto y de la prueba de recuperación.",
            ),
            Paso(
                "corte", "Migrar y validar el corte", "implementacion", True,
                "Cada etapa registra el resultado de las verificaciones y la decisión de continuar o revertir.",
                "Bitácora de corte y comprobaciones de datos y servicio.",
            ),
            Paso(
                "entrega", "Transferir la operación en nube", "transferencia", True,
                "El equipo receptor valida la guía de operación, monitoreo y recuperación.",
                "Guía operativa y acta de transferencia.",
            ),
        ),
    ),
    PlantillaFlujo(
        code="entidad-publica",
        version=1,
        name="Proyecto para entidad pública",
        family="dev",
        formality="alta",
        summary="Los términos de referencia y el contrato rigen los hitos y las conformidades.",
        steps=(
            Paso(
                "alcance", "Identificar obligaciones contractuales", "diagnostico", True,
                "La matriz identifica la fuente contractual, el entregable y el criterio de conformidad de cada obligación.",
                "Matriz de obligaciones con referencias a los términos de referencia y al contrato.",
            ),
            Paso(
                "plan", "Acordar hitos y responsables", "planificacion", True,
                "Cada hito del plan tiene fecha, entregable, responsable y procedimiento de revisión según el contrato.",
                "Plan de hitos registrado conforme al contrato.",
            ),
            Paso(
                "hitos", "Presentar entregables por hito", "implementacion", True,
                "Cada entregable previsto tiene constancia de presentación y registro de las observaciones recibidas.",
                "Cargos de presentación y registro de observaciones.",
            ),
            Paso(
                "conformidades", "Registrar las conformidades", "transferencia", True,
                "Cada hito que exige conformidad cuenta con la constancia emitida según el contrato.",
                "Constancias de conformidad y expediente de entrega.",
            ),
        ),
    ),
)


def stack(code: str) -> PlantillaStack | None:
    return next((template for template in STACKS if template.code == code), None)


def flujo(code: str) -> PlantillaFlujo | None:
    return next((template for template in FLUJOS if template.code == code), None)


def carpetas_pendientes(code: str, rutas: Iterable[str], phase: str) -> list[str]:
    """Devuelve las rutas exigibles ausentes en el orden de la plantilla.

    El inventario puede declarar una carpeta con barra final o listar archivos
    dentro de ella.
    """
    template = stack(code)
    if template is None:
        raise ValueError(f"Stack desconocido: {code}")
    if phase not in CLAVES:
        raise ValueError(f"Fase desconocida: {phase}")

    active_phases = CLAVES[:CLAVES.index(phase) + 1]
    paths = {path.replace("\\", "/") for path in rutas}
    files = tuple(path for path in paths if not path.endswith("/"))
    pending = []
    for folder in template.folders:
        if not folder.required or folder.phase not in active_phases:
            continue
        if folder.path in paths:
            continue
        if folder.path.endswith("/") and any(path.startswith(folder.path) for path in files):
            continue
        pending.append(folder.path)
    return pending

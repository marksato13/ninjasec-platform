"""Cartera real de Ninja Tech: ideas propias y posibles clientes.

A diferencia de `seed_demo_proyecto`, esto **no** es un ejemplo: son ideas y
prospectos reales, y por eso no llevan marca `[EJEMPLO]` ni usuarios falsos.

    python -m app.db.seed_cartera_real            # crea lo que falte
    python -m app.db.seed_cartera_real --borrar   # retira solo lo que creó

## Qué garantiza

* **No duplica.** Cada entrada se busca por un campo estable —el título de la
  idea, el RUC del prospecto— antes de crearse. Ejecutarlo dos veces no cambia
  nada la segunda vez.
* **No pisa lo editado a mano.** Si la entrada ya existe, se deja como está:
  quien la haya tocado desde el panel manda sobre esto.
* **No inventa datos de contacto.** Ver la nota de Vernie Architect.
* **Queda en la bitácora**, igual que si se hubiera creado desde el panel.
"""

from __future__ import annotations

import json
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.area import Area
from app.db.models.enums import LeadStatus, ProjectStatus
from app.db.models.lead import Lead
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_idea import ProjectIdea
from app.db.models.project_type import ProjectType
from app.db.models.service import Service
from app.modules.audit.services.audit_service import AuditService

ORG_SLUG = "ninjasec-internal"

# ─── Las ideas ───────────────────────────────────────────────────────────────

DOJO = "Dojo Ninja Tech"
STEAM = "Videojuego para Steam (por completar)"
LEYENDA = "Leyenda 7"

IDEAS: list[dict[str, object]] = [
    {
        "title": DOJO,
        "problem": (
            "Una PYME que ya tiene servidor, NAS o un equipo con GPU no sabe "
            "qué puede automatizar con IA sobre ese hardware sin alquilar nube "
            "ni mandar sus datos fuera. Hoy la respuesta se la da un "
            "consultor, por horas, y caduca en cuanto cambia el equipo."
        ),
        "stack": "Python 3.14, FastAPI, Jinja2, SQLAlchemy 2.0, Alembic, SQLite",
        "prompt": (
            "Producto web que se instala en la red del propio cliente. "
            "Inventaria el hardware, calcula qué modelos entran en esa memoria "
            "y propone un recorrido de automatizaciones ordenado por lo que "
            "cada una ahorra. Sin Node y sin paso de compilación, para que "
            "pueda vivir en el servidor que la PYME ya tiene encendido. "
            "Decidir si se ofrece como producto propio, como entregable de una "
            "consultoría o como las dos cosas."
        ),
        # Ya está construido y en marcha: no es una idea por evaluar.
        "status": "ready",
        "proyecto": True,
    },
    # Leyenda 7 entra como proyecto, no como idea por evaluar, porque ya está
    # construido y jugable: https://marksato13.github.io/leyenda-7/
    # Todo lo de abajo está leído del repositorio, no supuesto.
    {
        "title": LEYENDA,
        "problem": (
            "Un juego de fútbol peruano que se pueda jugar sin instalar nada y "
            "sin conexión. Los simuladores grandes piden consola, descarga de "
            "decenas de gigas y servidores; este abre en el navegador, corre "
            "desde un ZIP descomprimido y lleva su propia narración en "
            "castellano peruano."
        ),
        "stack": "HTML, JavaScript, CSS, WebGL 2, Blender, Python",
        "prompt": (
            "Fútbol 11 contra 11 en cancha de 105 × 68 m y fútbol 7 en "
            "64 × 40 m, con formaciones 4-3-3 y 4-4-2, arbitraje y penales a "
            "11 y 8 metros. Modelos hechos en Blender: botines con toperoles, "
            "manos con dedos, guantes de arquero y uniforme que conserva "
            "franja y escudo al moverse.\n\n"
            "Trae 43 locuciones propias que funcionan sin conexión, una cabina "
            "de voz para grabar gol, apertura, atajada y cierre en WAV, y un "
            "Estudio de Escenas aparte para analizar jugadas. «La Final · "
            "1994» es un penal que empieza con sol y acaba bajo la lluvia, y "
            "deja descargar el vídeo con el relato.\n\n"
            "Pide Chrome o Edge con WebGL 2. Queda por decidir lo de siempre: "
            "si es producto propio de Ninja Tech, hasta dónde llega el alcance "
            "de la primera versión pública y quién lo sostiene."
        ),
        "status": "ready",
        "proyecto": True,
    },
    # La idea de Roxwell. Entra a propósito incompleta: de ella consta que es
    # un videojuego para publicar en Steam y de quién es, y nada más. Se deja
    # escrito lo que falta en vez de rellenarlo con algo verosímil, porque un
    # género o un motor inventados aquí se leerían después como una decisión
    # tomada. Es el mismo criterio que con el correo del prospecto de abajo.
    #
    # `status` es "new" y NO se convierte en proyecto: una idea ya convertida
    # pierde en el panel los botones de editar y borrar, y esta nace para que
    # Roxwell la complete él mismo desde la pantalla.
    {
        "title": STEAM,
        "problem": (
            "Idea de Roxwell, admin de Ninja Dev. Un videojuego propio para "
            "publicar en Steam. Falta lo que decide si sale adelante: de qué "
            "va, para quién, con qué motor, quién lo hace y en cuánto tiempo. "
            "Mientras no esté eso, no hay nada que estimar ni que prometer."
        ),
        "stack": None,
        "prompt": (
            "Por completar desde el panel, idealmente por Roxwell:\n"
            "1. Género y referencias: a qué se parece y en qué se diferencia.\n"
            "2. Alcance de la primera versión publicable.\n"
            "3. Motor y plataformas, y si hay trabajo previo reutilizable.\n"
            "4. Equipo y horas por semana que puede sostener.\n"
            "5. Lo que pide Steam: cuota de publicación, edad del estudio y "
            "material de la ficha.\n"
            "6. Si es producto propio de Ninja Tech o proyecto personal suyo "
            "con apoyo del equipo. De esto depende todo lo demás."
        ),
        "status": "new",
        "proyecto": False,
    },
]

# ─── Los posibles clientes ───────────────────────────────────────────────────

# El correo y el teléfono NO figuran en ninguna fuente pública consultada, y un
# CRM con un correo inventado es peor que uno con el dato en blanco: alguien
# acabaría escribiendo ahí. Como la columna no admite vacío, se usa el dominio
# reservado `.invalid` (RFC 2606), que por definición no resuelve nunca y que
# esta base ya emplea con el mismo fin en `seed_demo_proyecto`. El nombre dice
# en voz alta lo que falta, para que se vea en la lista sin abrir la ficha.
SIN_CORREO = "falta-el-correo@vernie-architect.invalid"

PROSPECTOS: list[dict[str, object]] = [
    {
        "company_name": "VERNIE ARCHITECT S.A.C.",
        "contact_name": "Por identificar",
        "email": SIN_CORREO,
        "phone": None,
        "interest_area": "Página web o landing",
        "source": "Prospección · directorio público (RUC 20557188810)",
        "status": LeadStatus.NEW,
        "message": (
            "Constructora de Lurigancho, activa desde abril de 2014, "
            "empadronada en el Registro Nacional de Proveedores (puede "
            "contratar con el Estado). RUC 20557188810. Razón social anterior: "
            "Vernie Architec S.A.C.\n\n"
            "Propuesta: no tiene sitio web. El directorio público donde "
            "aparece ni siquiera registra uno, así que un cliente que la busca "
            "encuentra una ficha de terceros y ningún canal propio. Empezar "
            "por una landing de una página: quiénes son, qué construyen, obras "
            "hechas y un formulario de contacto.\n\n"
            "A favor: está a pie de la Universidad Unión en Ñaña, la misma "
            "zona de donde salen nuestros colaboradores, así que las visitas "
            "no cuestan viaje.\n\n"
            "Pendiente antes de contactar: conseguir correo y teléfono. No "
            "figuran en la fuente pública, y la dirección de este registro es "
            "un marcador, no un buzón real."
        ),
    },
]


class SinOrganizacion(RuntimeError):
    pass


def _organizacion(db: Session, organization_id: int | None) -> int:
    if organization_id is not None:
        return organization_id
    org_id = db.scalar(select(Organization.id).where(Organization.slug == ORG_SLUG))
    if org_id is None:
        raise SinOrganizacion(
            f"No existe la organización '{ORG_SLUG}': ejecuta antes el seed base."
        )
    return org_id


def _proyecto_para(db: Session, org_id: int, idea: ProjectIdea) -> Project | None:
    """Crea el proyecto de una idea ya emprendida, como hace `/ideas/{id}/convert`.

    Devuelve None si a la organización aún le falta catálogo. Se prefiere dejar
    la idea sin convertir a inventarle un área o un tipo: el panel la convierte
    después en dos clics, y un tipo inventado habría que ir a buscarlo.
    """
    servicio = db.scalar(
        select(Service).where(Service.organization_id == org_id).order_by(Service.id)
    )
    area_id = servicio.area_id if servicio else None
    if area_id is None:
        area_id = db.scalar(select(Area.id).where(Area.organization_id == org_id).order_by(Area.id))
    tipo_id = servicio.project_type_id if servicio else None
    if tipo_id is None:
        tipo_id = db.scalar(
            select(ProjectType.id)
            .where(ProjectType.organization_id.in_((org_id, None)))
            .order_by(ProjectType.id)
        )
    if area_id is None or tipo_id is None:
        return None

    proyecto = Project(
        organization_id=org_id,
        project_type_id=tipo_id,
        area_id=area_id,
        service_id=servicio.id if servicio else None,
        line_id=idea.line_id,
        name=idea.title,
        description=idea.problem[:255] if idea.problem else None,
        status=ProjectStatus.PLANNING,
    )
    db.add(proyecto)
    db.flush()
    return proyecto


def sembrar_cartera(db: Session, organization_id: int | None = None, admin_id: int | None = None) -> dict[str, int]:
    """Crea lo que falte y devuelve cuántas entradas se añadieron de cada tipo."""
    org_id = _organizacion(db, organization_id)
    auditoria = AuditService(db)
    hechas = {"ideas": 0, "proyectos": 0, "prospectos": 0}

    for datos in IDEAS:
        titulo = str(datos["title"])
        convertir = bool(datos.get("proyecto"))
        idea = db.scalar(
            select(ProjectIdea).where(
                ProjectIdea.organization_id == org_id, ProjectIdea.title == titulo
            )
        )
        if idea is None:
            idea = ProjectIdea(
                organization_id=org_id,
                title=titulo,
                problem=datos.get("problem"),
                stack=datos.get("stack"),
                prompt=datos.get("prompt"),
                status=str(datos.get("status", "new")),
            )
            db.add(idea)
            db.flush()
            hechas["ideas"] += 1
            auditoria.record(
                org_id, "project_idea.created", "project_ideas", str(idea.id), admin_id,
                metadata_json=json.dumps({"origen": "seed_cartera_real"}),
            )
        # Puede estar creada de antes y aún sin convertir: se comprueba aparte.
        if convertir and idea.project_id is None:
            proyecto = _proyecto_para(db, org_id, idea)
            if proyecto is not None:
                idea.project_id = proyecto.id
                if proyecto.service_id is not None:
                    idea.service_id = proyecto.service_id
                db.flush()
                hechas["proyectos"] += 1
                auditoria.record(
                    org_id, "project_idea.converted", "project_ideas", str(idea.id), admin_id,
                    metadata_json=json.dumps({"project_id": proyecto.id, "origen": "seed_cartera_real"}),
                )

    for datos in PROSPECTOS:
        correo = str(datos["email"])
        existe = db.scalar(
            select(Lead.id).where(Lead.organization_id == org_id, Lead.email == correo)
        )
        if existe is not None:
            continue
        lead = Lead(
            organization_id=org_id,
            company_name=datos.get("company_name"),
            contact_name=str(datos["contact_name"]),
            email=correo,
            phone=datos.get("phone"),
            interest_area=datos.get("interest_area"),
            message=datos.get("message"),
            status=datos.get("status", LeadStatus.NEW),
            source=datos.get("source"),
        )
        db.add(lead)
        db.flush()
        hechas["prospectos"] += 1
        auditoria.record(
            org_id, "lead.created", "leads", str(lead.id), admin_id,
            metadata_json=json.dumps({"origen": "seed_cartera_real"}),
        )

    return hechas


def borrar_cartera(db: Session, organization_id: int | None = None) -> dict[str, int]:
    """Retira lo que esta semilla crea, buscándolo por los mismos campos.

    El proyecto de una idea convertida **no** se borra: a partir de ahí pudo
    recibir tareas, equipo o seguimiento, y eso ya no lo puso esta semilla.
    """
    org_id = _organizacion(db, organization_id)
    quitadas = {"ideas": 0, "prospectos": 0}

    for datos in IDEAS:
        idea = db.scalar(
            select(ProjectIdea).where(
                ProjectIdea.organization_id == org_id, ProjectIdea.title == str(datos["title"])
            )
        )
        if idea is not None and idea.project_id is None:
            db.delete(idea)
            quitadas["ideas"] += 1

    for datos in PROSPECTOS:
        lead = db.scalar(
            select(Lead).where(
                Lead.organization_id == org_id,
                Lead.email == str(datos["email"]),
                Lead.converted_client_id.is_(None),
            )
        )
        if lead is not None:
            db.delete(lead)
            quitadas["prospectos"] += 1

    return quitadas


def main() -> int:
    from app.db.session import SessionLocal

    borrar = "--borrar" in sys.argv
    with SessionLocal() as db:
        try:
            resultado = borrar_cartera(db) if borrar else sembrar_cartera(db)
        except SinOrganizacion as e:
            print(f"error: {e}")
            return 1
        db.commit()
    verbo = "retiradas" if borrar else "creadas"
    print(f"Entradas {verbo}: " + ", ".join(f"{k}={v}" for k, v in resultado.items()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

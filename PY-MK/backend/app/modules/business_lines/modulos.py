"""Accesos por persona y por línea (37-P). Los gestiona solo el super_admin.

`GET /module-access` y `PUT /module-access/{id}` son la versión antigua (apagar o
encender); siguen sirviendo y equivalen al nivel `none`.
"""

from __future__ import annotations

import json
from datetime import date
from hashlib import sha256
from types import SimpleNamespace
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.common import accesos
from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.common.filtro_lineas import familias_de
from app.common.modulos_persona import ASIGNABLES, de_otra_linea
from app.core import capacidades as cap
from app.core.modulos import MODULOS, POR_CODIGO
from app.core.navegacion import opcion
from app.db.models.acceso import LineModulePolicy, UserCapability
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode
from app.db.models.user import User
from app.db.models.user_module_block import UserModuleBlock
from app.modules.audit.services.audit_service import AuditService

router = APIRouter(prefix="/module-access", tags=["module-access"])

_SUPER_ADMIN = require_roles(RoleCode.SUPER_ADMIN.value)
_STAFF = require_roles(RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value, RoleCode.COLLABORATOR.value)

NivelT = Literal["none", "read", "write"]
OrigenT = Literal["role", "family", "line", "user"]


# ------------------------------------------------------------------ versión antigua


class ModuloOut(BaseModel):
    code: str
    label: str
    roles: list[str]


class PersonaOut(BaseModel):
    user_id: int
    full_name: str
    email: str
    role_code: str
    is_active: bool
    blocked: list[str]
    # Sin acceso por no ser de sus líneas: se cambia dándole una línea.
    by_line: list[str]


class AccesosOut(BaseModel):
    modules: list[ModuloOut]
    users: list[PersonaOut]


class ApagadosIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    blocked: list[str] = Field(max_length=100)


def _persona(db: Session, u: User, codigos) -> PersonaOut:
    quien = SimpleNamespace(id=u.id, organization_id=u.organization_id, role=u.role_code.value)
    # Un código que ya no existe no se enseña.
    return PersonaOut(user_id=u.id, full_name=u.full_name, email=u.email, role_code=u.role_code.value,
                      is_active=u.is_active, blocked=sorted(c for c in codigos if c in POR_CODIGO),
                      by_line=sorted(de_otra_linea(familias_de(db, quien))))


def _personas(db: Session, organization_id: int) -> list[User]:
    return list(db.scalars(select(User).where(
        User.organization_id == organization_id, User.role_code.in_(ASIGNABLES)
    ).order_by(User.full_name, User.id)).all())


def _ajustes(db: Session, ids: list[int]) -> dict[int, dict[str, str]]:
    por: dict[int, dict[str, str]] = {}
    if ids:
        for uid, code, lvl in db.execute(select(UserModuleBlock.user_id, UserModuleBlock.module, UserModuleBlock.level)
                                         .where(UserModuleBlock.user_id.in_(ids), accesos.active_module_override())):
            por.setdefault(uid, {})[code] = lvl
    return por


@router.get("", response_model=AccesosOut)
def leer(user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)):
    personas = _personas(db, user.organization_id)
    por = _ajustes(db, [p.id for p in personas])
    return AccesosOut(
        modules=[ModuloOut(code=m.code, label=m.label, roles=list(m.roles)) for m in MODULOS],
        users=[_persona(db, p, [c for c, n in por.get(p.id, {}).items() if n == "none"]) for p in personas])


def _persona_ajustable(db: Session, user_id: int, organization_id: int) -> User:
    persona = db.scalar(select(User).where(
        User.id == user_id, User.organization_id == organization_id).with_for_update())
    if persona is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    if persona.role_code not in ASIGNABLES:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "Los accesos se ajustan solo a admins y colaboradores")
    return persona


def _fijar_niveles(db: Session, user_id: int, cambios: dict[str, str | None]) -> tuple[dict, dict]:
    """Aplica `módulo -> nivel` (None quita el ajuste). Devuelve (antes, después) de lo que cambió."""
    actuales = dict(db.execute(select(UserModuleBlock.module, UserModuleBlock.level).where(
        UserModuleBlock.user_id == user_id)).all())
    antes, despues = {}, {}
    for code, lvl in cambios.items():
        if actuales.get(code) == lvl:
            continue
        antes[code], despues[code] = actuales.get(code), lvl
        if lvl is None:
            db.execute(delete(UserModuleBlock).where(
                UserModuleBlock.user_id == user_id, UserModuleBlock.module == code))
        elif code in actuales:
            fila = db.get(UserModuleBlock, (user_id, code))
            fila.level = lvl
        else:
            db.add(UserModuleBlock(user_id=user_id, module=code, level=lvl))
    return antes, despues


@router.put("/{user_id}", response_model=PersonaOut)
def guardar(
    user_id: int, payload: ApagadosIn, user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)
):
    """Sustituye los módulos apagados de una persona por los enviados. No toca los ajustes de `read` o `write`."""
    persona = _persona_ajustable(db, user_id, user.organization_id)
    ahora = set(payload.blocked)
    if not ahora <= POR_CODIGO.keys():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese módulo no existe")
    previos = {c for c, n in _ajustes(db, [user_id]).get(user_id, {}).items() if n == "none"}
    cambios: dict[str, str | None] = {c: "none" for c in ahora}
    cambios.update({c: None for c in previos - ahora})
    antes, despues = _fijar_niveles(db, user_id, cambios)
    if antes:
        accesos.olvidar(db)
        # `levels` deja ver qué nivel tenía cada módulo antes (un `read` pasado a `none`, por ejemplo).
        AuditService(db).record(
            user.organization_id, "user.modules_updated", "users", str(user_id), user.id,
            metadata_json=json.dumps({"before": sorted(previos), "after": sorted(ahora),
                                      "levels": {"before": antes, "after": despues}}, sort_keys=True))
    return _persona(db, persona, ahora)


# --------------------------------------------------------------- niveles (37-P)


class ModuloMatriz(BaseModel):
    code: str
    label: str
    group: str
    family: str | None
    roles: list[str]


class CapacidadMatriz(BaseModel):
    code: str
    label: str
    description: str
    module: str
    roles: list[str]


class LineaMatriz(BaseModel):
    id: int
    name: str
    family: str | None
    policies: dict[str, NivelT]


class NivelEfectivoOut(BaseModel):
    level: NivelT
    source: OrigenT
    override: NivelT | None


class CapacidadOut(BaseModel):
    granted: bool
    source: Literal["role", "user"]
    override: bool | None


class PersonaMatriz(BaseModel):
    user_id: int
    full_name: str
    email: str
    role_code: str
    is_active: bool
    line_ids: list[int]
    modules: dict[str, NivelEfectivoOut]
    capabilities: dict[str, CapacidadOut]
    module_expirations: dict[str, date] = Field(default_factory=dict)
    permission_expirations: dict[str, date] = Field(default_factory=dict)


class MatrizOut(BaseModel):
    levels: list[NivelT]
    modules: list[ModuloMatriz]
    capabilities: list[CapacidadMatriz]
    lines: list[LineaMatriz]
    users: list[PersonaMatriz]


class CambioPersonaIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    modules: dict[str, NivelT | None] = Field(default_factory=dict, max_length=100)
    capabilities: dict[str, bool | None] = Field(default_factory=dict, max_length=50)
    module_expirations: dict[str, date | None] = Field(default_factory=dict, max_length=100)
    permission_expirations: dict[str, date | None] = Field(default_factory=dict, max_length=50)


class CambioLineaIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    policies: dict[str, Literal["none", "read"] | None] = Field(max_length=100)


class MiAccesoOut(BaseModel):
    role: str
    modules: dict[str, NivelT]
    menus: dict[str, NivelT]
    capabilities: list[str]


def _grupo(m) -> str:
    o = opcion("staff", m.menus[0]) if m.menus else None
    return o.grupo if o else "Otros"


def _module_expirations(db: Session, ids: list[int]) -> dict[int, dict[str, date]]:
    result: dict[int, dict[str, date]] = {}
    for user_id, module, expiration in db.execute(
        select(UserModuleBlock.user_id, UserModuleBlock.module, UserModuleBlock.expires_on).where(
            UserModuleBlock.user_id.in_(ids), UserModuleBlock.expires_on.is_not(None)
        )
    ):
        result.setdefault(user_id, {})[module] = expiration
    return result


def _fila(u: User, suyas: set[int], ajustes: dict[str, str], finos: dict[str, tuple[bool, date | None]],
          d: accesos.Datos, expirations: dict[str, date]) -> PersonaMatriz:
    rol = u.role_code.value
    mods = accesos.calcular(rol, suyas, {k: v for k, v in ajustes.items() if k in POR_CODIGO}, d)
    perms = accesos.permisos(rol, mods, {k: v for k, (v, _) in finos.items()})
    return PersonaMatriz(
        user_id=u.id, full_name=u.full_name, email=u.email, role_code=rol, is_active=u.is_active,
        line_ids=sorted(suyas & d.activas.keys()),
        module_expirations=expirations,
        permission_expirations={k: end for k, (_, end) in finos.items()
                                if end is not None and perms[k][2] is not None},
        modules={c: NivelEfectivoOut(level=n.level, source=n.source, override=n.override) for c, n in mods.items()},
        capabilities={c: CapacidadOut(granted=g, source=s, override=o) for c, (g, s, o) in perms.items()})


def _lineas_de(db: Session, ids: list[int]) -> dict[int, set[int]]:
    por: dict[int, set[int]] = {}
    if ids:
        for uid, lid in db.execute(select(UserLine.user_id, UserLine.line_id).where(UserLine.user_id.in_(ids))):
            por.setdefault(uid, set()).add(lid)
    return por


def _finos_de(db: Session, ids: list[int]) -> dict[int, dict[str, tuple[bool, date | None]]]:
    by_person: dict[int, dict[str, tuple[bool, date | None]]] = {}
    if ids:
        valid = select(
            UserCapability.user_id, UserCapability.capability, UserCapability.granted, UserCapability.expires_on
        ).where(UserCapability.user_id.in_(ids), accesos.active_permission_override())
        for uid, code, granted, end in db.execute(valid):
            if code in cap.POR_CODIGO:
                by_person.setdefault(uid, {})[code] = (granted, end)
    return by_person


def _fila_de(db: Session, u: User) -> PersonaMatriz:
    d = accesos.datos(db, u.organization_id)
    return _fila(u, _lineas_de(db, [u.id]).get(u.id, set()), _ajustes(db, [u.id]).get(u.id, {}),
                 _finos_de(db, [u.id]).get(u.id, {}), d, _module_expirations(db, [u.id]).get(u.id, {}))


@router.get("/matrix", response_model=MatrizOut)
def matriz(user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)):
    """Quién ve y quién hace qué: cada persona, cada módulo y cada permiso fino, con el motivo."""
    d = accesos.datos(db, user.organization_id)
    personas = _personas(db, user.organization_id)
    ids = [p.id for p in personas]
    lineas, ajustes, finos = _lineas_de(db, ids), _ajustes(db, ids), _finos_de(db, ids)
    expirations = _module_expirations(db, ids)
    filas_linea = db.scalars(select(BusinessLine).where(BusinessLine.id.in_(d.activas)).order_by(
        BusinessLine.name, BusinessLine.id)).all() if d.activas else []
    return MatrizOut(
        levels=list(accesos.NIVELES),
        modules=[ModuloMatriz(code=m.code, label=m.label, group=_grupo(m), family=m.familia, roles=list(m.roles))
                 for m in MODULOS],
        capabilities=[CapacidadMatriz(code=c.code, label=c.label, description=c.description, module=c.module,
                                      roles=list(c.asignable_a)) for c in cap.CAPACIDADES],
        lines=[LineaMatriz(id=x.id, name=x.name, family=x.family, policies=d.politicas.get(x.id, {}))
               for x in filas_linea],
        users=[_fila(p, lineas.get(p.id, set()), ajustes.get(p.id, {}), finos.get(p.id, {}), d, expirations.get(p.id, {}))
               for p in personas])


# Versiones explícitas: un cambio de contenido invalida las vistas previas anteriores.
_TEMPLATES = {
    "instructor": (1, "Instructor", {"training": "write"}, {"training.instructor": True}),
    "comercial": (1, "Comercial", {"leads": "write", "clients": "read", "quotes": "read"}, {}),
    "auditor-junior": (1, "Auditor junior", {"reviews": "read"}, {}),
}


class TemplateConfirmation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")


def _template_preview(db: Session, persona: User, template_id: str):
    template = _TEMPLATES.get(template_id)
    if template is None:
        raise HTTPException(404, "Plantilla no encontrada")
    version, _, modules, capabilities = template
    current = _fila_de(db, persona)
    if not persona.is_active:
        raise HTTPException(422, "La persona debe estar activa")
    if any(code in current.permission_expirations for code in capabilities):
        raise HTTPException(422, "Resuelve primero las fechas de fin de los permisos de esta plantilla")
    if any(code in current.module_expirations for code in modules):
        raise HTTPException(422, "Resuelve primero las fechas de fin de los módulos de esta plantilla")
    if any(accesos.techo(current.role_code, code) == "none" or current.modules[code].source == "family"
           for code in modules):
        raise HTTPException(422, "La plantilla excede los accesos permitidos por el rol o la línea")
    if any(current.role_code not in cap.POR_CODIGO[code].asignable_a for code in capabilities):
        raise HTTPException(422, "La plantilla incluye un permiso que no corresponde a este rol")

    changes = [
        {"kind": "module", "code": code, "label": POR_CODIGO[code].label,
         "before": current.modules[code].level, "after": level,
         "previous_override": current.modules[code].override}
        for code, level in modules.items() if current.modules[code].override != level
    ] + [
        {"kind": "capability", "code": code, "label": cap.POR_CODIGO[code].label,
         "before": current.capabilities[code].granted, "after": granted,
         "previous_override": current.capabilities[code].override}
        for code, granted in capabilities.items() if current.capabilities[code].override != granted
    ]
    snapshot = current.model_dump(mode="json", exclude={"email", "full_name"})
    revision = sha256(json.dumps([template_id, version, snapshot, modules, capabilities],
                                 sort_keys=True).encode()).hexdigest()
    return {"version": version, "revision": revision, "changes": changes}


@router.get("/templates")
def list_access_templates(user: CurrentUser = Depends(_SUPER_ADMIN)):
    return [{"id": code, "version": version, "label": label}
            for code, (version, label, _, _) in _TEMPLATES.items()]


@router.get("/{user_id}/templates/{template_id}")
def preview_access_template(
    user_id: int, template_id: str, user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)
):
    persona = _persona_ajustable(db, user_id, user.organization_id)
    return _template_preview(db, persona, template_id)


@router.put("/{user_id}/templates/{template_id}", response_model=PersonaMatriz)
def apply_access_template(
    user_id: int, template_id: str, confirmation: TemplateConfirmation,
    user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)
):
    persona = _persona_ajustable(db, user_id, user.organization_id)
    # Mantiene estables las políticas de las líneas vigentes durante la confirmación.
    line_ids = _lineas_de(db, [user_id]).get(user_id, set())
    if line_ids:
        db.scalars(select(BusinessLine.id).where(BusinessLine.id.in_(line_ids),
                    BusinessLine.organization_id == user.organization_id).order_by(BusinessLine.id)
                   .with_for_update()).all()
    preview = _template_preview(db, persona, template_id)
    if confirmation.version != preview["version"] or confirmation.revision != preview["revision"]:
        raise HTTPException(409, "Los accesos cambiaron. Vuelve a previsualizar la plantilla")
    _, _, modules, capabilities = _TEMPLATES[template_id]
    return _save_person_access(db, user, persona, CambioPersonaIn(modules=modules, capabilities=capabilities),
                               template={"id": template_id, "version": confirmation.version})


@router.put("/{user_id}/levels", response_model=PersonaMatriz)
def ajustar_persona(
    user_id: int, payload: CambioPersonaIn, user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)
):
    """Fija el nivel de una persona en módulos y le da o quita permisos finos. `null` vuelve a lo de su rol y línea."""
    persona = _persona_ajustable(db, user_id, user.organization_id)
    return _save_person_access(db, user, persona, payload)


def _permission_changes(db: Session, user_id: int, payload: CambioPersonaIn, today: date):
    """La fila de usuario ya está bloqueada. Una fecha sola nunca reactiva un permiso vencido."""
    codes = payload.capabilities.keys() | payload.permission_expirations.keys()
    before, after, dates_before, dates_after = {}, {}, {}, {}
    if not codes:
        return before, after, dates_before, dates_after
    rows = {item.capability: item for item in db.scalars(select(UserCapability).where(
        UserCapability.user_id == user_id, UserCapability.capability.in_(codes)
    ))}
    for code in sorted(codes):
        row = rows.get(code)
        old = row.granted if row else None
        old_end = row.expires_on if row else None
        expired = old_end is not None and old_end < today
        value = payload.capabilities.get(code, None if expired else old)
        end = payload.permission_expirations.get(code, None if expired else old_end)
        if end is not None and end < today:
            raise HTTPException(422, "La fecha de fin del permiso ya pasó en Lima")
        if value is None:
            if code in payload.permission_expirations and (code not in payload.capabilities or end is not None):
                raise HTTPException(422, "La fecha requiere un ajuste de permiso vigente")
            end = None
        if (value, end) == (old, old_end):
            continue
        if old != value or expired:
            before[code], after[code] = old, value
        if end != old_end:
            dates_before[code] = old_end.isoformat() if old_end else None
            dates_after[code] = end.isoformat() if end else None
        if value is None:
            db.delete(row)
        elif row is None:
            db.add(UserCapability(user_id=user_id, capability=code, granted=value, expires_on=end))
        else:
            row.granted, row.expires_on = value, end
    return before, after, dates_before, dates_after


def _save_person_access(
    db: Session, user: CurrentUser, persona: User, payload: CambioPersonaIn, template: dict | None = None,
) -> PersonaMatriz:
    user_id = persona.id
    rol = persona.role_code.value
    for code, lvl in payload.modules.items():
        if code not in POR_CODIGO:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"El módulo {code} no existe")
        if lvl is not None and lvl != "none" and accesos.techo(rol, code) == "none":
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                                f"Su rol no puede usar el módulo {code}: cambia antes el rol")
    for code in payload.capabilities.keys() | payload.permission_expirations.keys():
        c = cap.POR_CODIGO.get(code)
        if c is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"El permiso {code} no existe")
        if rol not in c.asignable_a:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"El permiso {code} no se da a su rol")
    expirations_before, expirations_after = {}, {}
    today = accesos.access_date_in_lima()
    for code, expiration in payload.module_expirations.items():
        if code not in POR_CODIGO or (expiration is not None and expiration < today):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Fecha de fin o módulo inválido")
        existing = db.get(UserModuleBlock, (user_id, code))
        next_level = payload.modules.get(code, existing.level if existing else None)
        if next_level is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "La fecha requiere un ajuste de módulo")
        previous = existing.expires_on if existing else None
        if previous != expiration:
            expirations_before[code] = previous.isoformat() if previous else None
            expirations_after[code] = expiration.isoformat() if expiration else None
    permission_changes = _permission_changes(db, user_id, payload, today)
    antes, despues = _fijar_niveles(db, user_id, dict(payload.modules))
    if expirations_after:
        db.flush()
        for code in expirations_after:
            db.get(UserModuleBlock, (user_id, code)).expires_on = payload.module_expirations[code]
    p_antes, p_despues, dates_before, dates_after = permission_changes
    accesos.olvidar(db)
    if antes or p_antes or expirations_after or dates_after:
        # AuditService hace el commit: el cambio y su registro van juntos.
        AuditService(db).record(
            user.organization_id, "user.access_updated", "users", str(user_id), user.id,
            metadata_json=json.dumps({"modules": {"before": antes, "after": despues},
                                      "capabilities": {"before": p_antes, "after": p_despues},
                                      "permission_expirations": {"before": dates_before, "after": dates_after},
                                      "module_expirations": {"before": expirations_before, "after": expirations_after},
                                      **({"template": template} if template else {})},
                                     sort_keys=True))
    return _fila_de(db, persona)


@router.put("/lines/{line_id}", response_model=LineaMatriz)
def ajustar_linea(
    line_id: int, payload: CambioLineaIn, user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)
):
    """Limita módulos para quien trabaja en esta línea. `null` quita el límite."""
    linea = db.scalar(select(BusinessLine).where(
        BusinessLine.id == line_id, BusinessLine.organization_id == user.organization_id).with_for_update())
    if linea is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Línea no encontrada")
    if not payload.policies.keys() <= POR_CODIGO.keys():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese módulo no existe")
    actuales = dict(db.execute(select(LineModulePolicy.module, LineModulePolicy.level).where(
        LineModulePolicy.line_id == line_id)).all())
    antes, despues = {}, {}
    for code, lvl in payload.policies.items():
        if actuales.get(code) == lvl:
            continue
        antes[code], despues[code] = actuales.get(code), lvl
        if lvl is None:
            db.execute(delete(LineModulePolicy).where(
                LineModulePolicy.line_id == line_id, LineModulePolicy.module == code))
        elif code in actuales:
            db.get(LineModulePolicy, (line_id, code)).level = lvl
        else:
            db.add(LineModulePolicy(line_id=line_id, module=code, level=lvl))
        actuales[code] = lvl
    accesos.olvidar(db)
    if antes:
        AuditService(db).record(
            user.organization_id, "line.access_updated", "business_lines", str(line_id), user.id,
            metadata_json=json.dumps({"before": antes, "after": despues}, sort_keys=True))
    return LineaMatriz(id=linea.id, name=linea.name, family=linea.family,
                       policies={k: v for k, v in actuales.items() if v is not None})


@router.get("/me", response_model=MiAccesoOut)
def mi_acceso(user: CurrentUser = Depends(_STAFF), db: Session = Depends(get_db)):
    """Lo que puede usar quien pregunta, para que la interfaz no ofrezca lo que el servidor rechazará."""
    acc = accesos.de_persona(db, user)
    mods = {c: n.level for c, n in acc.modulos.items()}
    return MiAccesoOut(
        role=user.role, modules=mods,
        menus={menu: mods[m.code] for m in MODULOS for menu in m.menus},
        capabilities=sorted(c for c, (si, _, _) in acc.permisos.items() if si))

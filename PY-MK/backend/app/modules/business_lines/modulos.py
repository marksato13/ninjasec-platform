"""Módulos por persona. Los gestiona solo el super_admin."""

from __future__ import annotations

import json
from types import SimpleNamespace

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.common.deps.auth import CurrentUser, require_roles
from app.common.deps.database import get_db
from app.common.filtro_lineas import familias_de
from app.common.modulos_persona import ASIGNABLES, de_otra_linea
from app.core.modulos import MODULOS, POR_CODIGO
from app.db.models.enums import RoleCode
from app.db.models.user import User
from app.db.models.user_module_block import UserModuleBlock
from app.modules.audit.services.audit_service import AuditService

router = APIRouter(prefix="/module-access", tags=["module-access"])

_SUPER_ADMIN = require_roles(RoleCode.SUPER_ADMIN.value)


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


@router.get("", response_model=AccesosOut)
def leer(user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)):
    personas = db.scalars(select(User).where(
        User.organization_id == user.organization_id, User.role_code.in_(ASIGNABLES)
    ).order_by(User.full_name, User.id)).all()
    por: dict[int, list[str]] = {}
    for uid, code in db.execute(select(UserModuleBlock.user_id, UserModuleBlock.module).where(
            UserModuleBlock.user_id.in_([p.id for p in personas]))):
        por.setdefault(uid, []).append(code)
    return AccesosOut(
        modules=[ModuloOut(code=m.code, label=m.label, roles=list(m.roles)) for m in MODULOS],
        users=[_persona(db, p, por.get(p.id, [])) for p in personas])


@router.put("/{user_id}", response_model=PersonaOut)
def guardar(
    user_id: int, payload: ApagadosIn, user: CurrentUser = Depends(_SUPER_ADMIN), db: Session = Depends(get_db)
):
    """Sustituye los módulos apagados de una persona por los enviados."""
    persona = db.scalar(select(User).where(
        User.id == user_id, User.organization_id == user.organization_id).with_for_update())
    if persona is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    if persona.role_code not in ASIGNABLES:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "Los módulos se apagan solo a admins y colaboradores")
    ahora = set(payload.blocked)
    if not ahora <= POR_CODIGO.keys():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Ese módulo no existe")
    antes = set(db.scalars(select(UserModuleBlock.module).where(UserModuleBlock.user_id == user_id)))
    if antes != ahora:
        db.execute(delete(UserModuleBlock).where(
            UserModuleBlock.user_id == user_id, UserModuleBlock.module.in_(antes - ahora)))
        db.add_all([UserModuleBlock(user_id=user_id, module=c) for c in sorted(ahora - antes)])
        AuditService(db).record(
            user.organization_id, "user.modules_updated", "users", str(user_id), user.id,
            metadata_json=json.dumps({"before": sorted(antes), "after": sorted(ahora)}))
    return _persona(db, persona, ahora)

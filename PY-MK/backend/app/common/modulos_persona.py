"""Qué módulos tiene apagados quien pide. Se comprueba en `get_current_user`."""

from __future__ import annotations

from fastapi import HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.modulos import modulo_de
from app.db.models.enums import RoleCode
from app.db.models.user_module_block import UserModuleBlock
from app.modules.auth.schemas import CurrentUser

ASIGNABLES = (RoleCode.ADMIN, RoleCode.COLLABORATOR)
_ROLES = frozenset(r.value for r in ASIGNABLES)


def apagados(db: Session, user: CurrentUser) -> frozenset[str]:
    """Al super_admin y al cliente no se les apaga nada."""
    if user.role not in _ROLES:
        return frozenset()
    return frozenset(db.scalars(select(UserModuleBlock.module).where(UserModuleBlock.user_id == user.id)))


def exigir(db: Session, user: CurrentUser, request: Request) -> None:
    modulo = modulo_de(request.method, request.scope["path"])
    if modulo is not None and modulo in apagados(db, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes acceso a este módulo")

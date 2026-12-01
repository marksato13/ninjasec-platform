"""Qué módulos tiene apagados quien pide. Se comprueba en `get_current_user`."""

from __future__ import annotations

from fastapi import HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.filtro_lineas import familias_de
from app.core.modulos import MENUS_DE_FAMILIA, MODULOS, POR_CODIGO, modulo_de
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


def de_otra_linea(familias: frozenset[str]) -> frozenset[str]:
    """Módulos que son solo de una familia en la que no trabaja."""
    return frozenset(m.code for m in MODULOS if m.familia and m.familia not in familias)


def menus_sin_acceso(db: Session, user: CurrentUser) -> list[str]:
    """Lo que el super_admin le apagó y lo que no es de sus líneas."""
    familias = familias_de(db, user)
    codigos = apagados(db, user) | de_otra_linea(familias)
    menus = {m for c in codigos if c in POR_CODIGO for m in POR_CODIGO[c].menus}
    return sorted(menus.union(*(v for f, v in MENUS_DE_FAMILIA.items() if f not in familias)))


def exigir(db: Session, user: CurrentUser, request: Request) -> None:
    modulo = modulo_de(request.method, request.scope["path"])
    if modulo is None:
        return
    # Leer lo de otra línea no da error: los datos de sus clientes ya salen filtrados y otras pantallas los consultan.
    escribe = request.method not in ("GET", "HEAD", "OPTIONS")
    if modulo in apagados(db, user) or (escribe and modulo in de_otra_linea(familias_de(db, user))):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes acceso a este módulo")

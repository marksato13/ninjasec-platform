"""Qué módulos puede usar quien pide, y a qué nivel. Se comprueba en `get_current_user`.

El cálculo está en `app.common.accesos` (37-P); aquí solo se aplica a la petición.
"""

from __future__ import annotations

from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session

from app.common import accesos
from app.common.filtro_lineas import familias_de
from app.core.modulos import MENUS_DE_FAMILIA, MODULOS, POR_CODIGO, modulo_de
from app.db.models.enums import RoleCode
from app.modules.auth.schemas import CurrentUser

ASIGNABLES = (RoleCode.ADMIN, RoleCode.COLLABORATOR)
_LEE = ("GET", "HEAD", "OPTIONS")


def apagados(db: Session, user: CurrentUser) -> frozenset[str]:
    """Módulos sin acceso por ajuste personal o por su línea. Al super_admin y al cliente, ninguno.

    Lo de otra familia no cuenta: eso solo impide escribir (ver `de_otra_linea`).
    """
    if user.role not in accesos.AJUSTABLES:
        return frozenset()
    return frozenset(c for c, n in accesos.de_persona(db, user).modulos.items()
                     if n.level == "none" and (n.source in ("user", "line") or n.override == "none"))


def de_otra_linea(familias: frozenset[str]) -> frozenset[str]:
    """Módulos que son solo de una familia en la que no trabaja."""
    return frozenset(m.code for m in MODULOS if m.familia and m.familia not in familias)


def menus_sin_acceso(db: Session, user: CurrentUser) -> list[str]:
    """Menús de los módulos que no puede usar, más las pantallas de una familia que no es suya."""
    if user.role not in accesos.AJUSTABLES:
        return []
    acc = accesos.de_persona(db, user)
    codigos = {c for c, n in acc.modulos.items() if n.level == "none" and n.source != "role"}
    menus = {m for c in codigos if c in POR_CODIGO for m in POR_CODIGO[c].menus}
    fam = familias_de(db, user)
    return sorted(menus.union(*(v for f, v in MENUS_DE_FAMILIA.items() if f not in fam)))


def exigir(db: Session, user: CurrentUser, request: Request) -> None:
    modulo = modulo_de(request.method, request.scope["path"])
    if modulo is None or user.role not in accesos.AJUSTABLES:
        return
    n = accesos.de_persona(db, user).modulos[modulo]
    escribe = request.method not in _LEE
    # Apagado a mano: nada, ni leer. Vale también si su rol no usa las pantallas del módulo.
    if n.override == "none":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes acceso a este módulo")
    # Lo de otra familia se puede leer: los datos de sus clientes ya salen filtrados y otras pantallas los consultan.
    if n.level == "none" and n.source == "family" and not escribe:
        return
    # El techo del rol ya lo impone `require_roles` en cada ruta, con su propio error.
    if n.level == "none" and n.source == "role":
        return
    if n.level == "none" or (escribe and n.level != "write"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes acceso a este módulo")

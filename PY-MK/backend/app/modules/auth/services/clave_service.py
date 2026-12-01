"""Contraseñas: enlace de un solo uso y cierre de las sesiones anteriores."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.core.time_utils import utcnow
from app.db.models.enums import UserStatus
from app.db.models.password_link import PasswordLink
from app.db.models.user import User

VIGENCIA = timedelta(hours=24)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def crear_enlace(db: Session, user: User) -> tuple[str, datetime]:
    """Anula el enlace anterior. No hace commit."""
    token = secrets.token_urlsafe(32)
    caduca = utcnow() + VIGENCIA
    db.execute(delete(PasswordLink).where(PasswordLink.user_id == user.id))
    db.add(PasswordLink(user_id=user.id, token_hash=_hash(token), expires_at=caduca))
    return token, caduca


def poner_clave(db: Session, user: User, clave: str) -> None:
    """Cambia la contraseña, anula su enlace y cierra las sesiones abiertas. No hace commit."""
    user.password_hash = hash_password(clave)
    user.must_change_password = False
    user.token_version = User.token_version + 1
    db.execute(delete(PasswordLink).where(PasswordLink.user_id == user.id))


def usar_enlace(db: Session, token: str) -> User | None:
    """Gasta el enlace: solo una petición puede borrarlo. No hace commit."""
    h = _hash(token)
    user_id = db.scalar(select(PasswordLink.user_id).where(PasswordLink.token_hash == h))
    user = db.get(User, user_id) if user_id is not None else None
    if user is None or not user.is_active or user.status != UserStatus.ACTIVE:
        return None
    gastado = db.execute(delete(PasswordLink).where(PasswordLink.token_hash == h, PasswordLink.expires_at > utcnow()))
    return user if gastado.rowcount == 1 else None

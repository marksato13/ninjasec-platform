"""Recuperación personal. El correo viaja fuera de la petición pública."""

import hashlib
import logging
import secrets
from datetime import timedelta
from urllib.parse import urlsplit

from pydantic import EmailStr, TypeAdapter
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.common.email import enviar_correo
from app.core.config import settings
from app.core.time_utils import utcnow
from app.db.models.enums import UserStatus
from app.db.models.password_link import AccountRecovery
from app.db.models.user import User
from app.db.session import SessionLocal
from app.modules.audit.services.audit_service import AuditService

logger = logging.getLogger(__name__)
EMAIL = "email"
BACKUP = "backup"
EMAIL_LIFETIME = timedelta(minutes=15)
CODE_LIFETIME = timedelta(days=365)
EMAIL_PREFIX = "mail."


def _digest(kind: str, value: str) -> str:
    return hashlib.sha256(f"{kind}:{value}".encode()).hexdigest()


def active_user(db: Session, **filters) -> User | None:
    return db.scalar(
        select(User).filter_by(**filters).where(
            User.is_active.is_(True), User.status == UserStatus.ACTIVE
        ).with_for_update().execution_options(populate_existing=True)
    )


def revoke_recovery(db: Session, user: User) -> None:
    db.execute(delete(AccountRecovery).where(
        AccountRecovery.organization_id == user.organization_id,
        AccountRecovery.user_id == user.id,
    ))


def generate_codes(db: Session, user: User) -> list[str]:
    db.execute(delete(AccountRecovery).where(
        AccountRecovery.organization_id == user.organization_id,
        AccountRecovery.user_id == user.id, AccountRecovery.kind == BACKUP,
    ))
    batch = []
    for _ in range(5):
        raw = secrets.token_hex(16).upper()
        batch.append("-".join(raw[i:i+4] for i in range(0, len(raw), 4)))
        db.add(AccountRecovery(
            organization_id=user.organization_id, user_id=user.id, kind=BACKUP,
            digest=_digest(BACKUP, raw), expires_at=utcnow() + CODE_LIFETIME,
        ))
    AuditService(db).record(user.organization_id, "user.recovery_codes_generated",
                            "users", str(user.id), user.id)
    return batch


def consume(db: Session, value: str, *, email: str | None = None) -> User | None:
    """La segunda comprobación, bajo bloqueo, evita aceptar dos veces una prueba."""
    kind = EMAIL if email is None else BACKUP
    if kind == BACKUP:
        value = value.strip().upper().replace("-", "").replace(" ", "")
    digest = _digest(kind, value)
    row = db.get(AccountRecovery, digest)
    if row is None or row.kind != kind or row.expires_at <= utcnow():
        return None
    user = active_user(db, id=row.user_id, organization_id=row.organization_id)
    if user is None or (email is not None and user.email != email.strip()):
        return None
    spent = db.execute(delete(AccountRecovery).where(
        AccountRecovery.digest == digest, AccountRecovery.user_id == user.id,
        AccountRecovery.organization_id == user.organization_id,
        AccountRecovery.kind == kind, AccountRecovery.expires_at > utcnow(),
    ))
    return user if spent.rowcount == 1 else None


def _origin() -> str | None:
    # El origen procede de configuración, nunca de Host, Origin o cabeceras del proxy.
    origin = settings.recovery_origin.strip().rstrip("/")
    try:
        url = urlsplit(origin)
        if not url.hostname or url.username or url.password or url.path or url.query or url.fragment:
            return None
        if "\\" in origin or any(c.isspace() for c in origin):
            return None
        if url.port == 0:
            return None
        if url.scheme == "https" or (not settings.is_production and url.scheme == "http"
                                    and url.hostname in {"localhost", "127.0.0.1", "::1"}):
            return origin
    except ValueError:
        return None
    return None


def _recipient(address: str) -> str | None:
    try:
        valid = TypeAdapter(EmailStr).validate_python(address)
    except ValueError:
        return None
    # No aceptar formato «Nombre <correo>» ni destinatarios adicionales.
    return address if address.casefold() == valid.casefold() else None


def _send(address: str, subject: str, message: str) -> bool:
    if not _recipient(address) or (settings.is_production and not (settings.smtp_use_tls or settings.smtp_use_ssl)):
        return False
    try:
        return enviar_correo(subject, message, destino=address)
    except Exception as exc:
        logger.warning("No se pudo preparar el aviso personal (%s)", type(exc).__name__)
        return False


def notify_changed(address: str) -> None:
    _send(address, "Se cambió tu contraseña de Ninja Tech",
          "Se restableció tu contraseña y se cerraron tus sesiones. "
          "Si no fuiste tú, comunícate de inmediato con tu administrador. "
          "Al volver a ingresar, genera nuevos códigos de respaldo.")


def issue_email(db: Session, user: User, actor_id: int | None = None) -> bool:
    """Recibe una cuenta activa bloqueada. Un pedido anónimo no revoca otros accesos."""
    origin = _origin()
    recipient = _recipient(user.email)
    if not origin or not recipient:
        return False
    now = utcnow()
    scope = (AccountRecovery.user_id == user.id,
             AccountRecovery.organization_id == user.organization_id,
             AccountRecovery.kind == EMAIL)
    db.execute(delete(AccountRecovery).where(*scope, AccountRecovery.expires_at <= now))
    if db.scalar(select(func.count()).select_from(AccountRecovery).where(*scope)) >= 3:
        return False
    raw = EMAIL_PREFIX + secrets.token_urlsafe(32)
    digest = _digest(EMAIL, raw)
    uid, org = user.id, user.organization_id
    db.add(AccountRecovery(organization_id=org, user_id=uid, kind=EMAIL,
                           digest=digest, expires_at=now + EMAIL_LIFETIME))
    AuditService(db).record(org, "user.recovery_requested", "users", str(uid), actor_id)
    # Ningún bloqueo de usuario se mantiene durante la conexión de correo.
    sent = _send(recipient, "Recupera tu acceso a Ninja Tech",
                 f"Para elegir otra contraseña, abre este enlace en los próximos 15 minutos:\n\n"
                 f"{origin}/clave#{raw}\n\nSolo puedes usarlo una vez. No lo compartas. "
                 "Si no solicitaste el cambio, ignora este correo.")
    if not sent:
        db.execute(delete(AccountRecovery).where(AccountRecovery.digest == digest,
                                                AccountRecovery.organization_id == org))
    AuditService(db).record(org, "user.recovery_sent" if sent else "user.recovery_failed",
                            "users", str(uid), actor_id)
    return sent


def request_by_email(address: str) -> None:
    """Sesión propia tras devolver la misma respuesta para todas las cuentas."""
    try:
        with SessionLocal() as db:
            user = active_user(db, email=address)
            if user:
                issue_email(db, user)
    except Exception as exc:
        logger.warning("No se completó la solicitud de recuperación (%s)", type(exc).__name__)

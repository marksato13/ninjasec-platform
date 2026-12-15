"""Cliente de control en otra empresa. Solo dentro del Compose efímero de QA."""
import json
import os
import sys
from uuid import uuid4

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.models.client import Client
from app.db.models.client_profile import ClientProfile
from app.db.models.enums import ClientStatus, RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.user import User
from app.db.session import SessionLocal


def create_customer(db, email: str, password: str) -> None:
    suffix = uuid4().hex
    org = Organization(name=f"Portal QA {suffix}", slug=f"qa-{suffix}")
    role = db.execute(select(Role).where(Role.code == RoleCode.CLIENT.value)).scalar_one()
    db.add(org)
    db.flush()
    client = Client(organization_id=org.id, company_name=f"Cliente QA {suffix}",
                    commercial_status=ClientStatus.ACTIVE)
    user = User(
        organization_id=org.id, role_id=role.id, role_code=RoleCode.CLIENT,
        full_name="Portal QA", email=email, password_hash=hash_password(password),
        status=UserStatus.ACTIVE, is_active=True,
    )
    db.add_all([user, client])
    db.flush()
    db.add(ClientProfile(user_id=user.id, client_id=client.id, access_level="standard"))


if __name__ == "__main__":
    if (os.getenv("NINJASEC_TEST_FIXTURE") != "portal-ci" or settings.is_production
            or not settings.seed_on_startup or settings.app_env not in {"development", "testing", "test", "ci"}):
        raise SystemExit("Solo para QA desechable con datos de prueba.")
    with SessionLocal.begin() as session:
        create_customer(session, **json.load(sys.stdin))

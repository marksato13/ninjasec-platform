from datetime import datetime

from pydantic import field_validator

from app.common.schemas.base import ORMModel


class UserRead(ORMModel):
    id: int
    full_name: str
    email: str
    role_code: str
    job_title: str | None = None
    is_active: bool
    last_login_at: datetime | None = None
    """Cuándo entró por última vez.

    La pantalla de usuarios lo pedía desde el principio y nadie lo mandaba, así
    que enseñaba «Sin accesos registrados» a todo el mundo, incluso a quien
    había entrado esa misma mañana. Importa porque desde esa pantalla se borra
    gente, y «nunca entró» es justo la razón por la que uno decide borrarla.
    """
    created_at: datetime | None = None
    updated_at: datetime | None = None


class UserCreate(ORMModel):
    organization_id: int
    role_code: str
    full_name: str
    email: str
    password: str
    job_title: str | None = None

    # En un validador y no en Field: el contrato publicado no cambia.
    @field_validator("password")
    @classmethod
    def _largo(cls, v: str) -> str:
        if not 8 <= len(v) <= 128:
            raise ValueError("La contraseña debe tener entre 8 y 128 caracteres")
        return v


class PasswordLinkRead(ORMModel):
    token: str
    expires_at: datetime


class UserUpdate(ORMModel):
    full_name: str | None = None
    job_title: str | None = None
    is_active: bool | None = None
    role_code: str | None = None  # solo super_admin puede modificar este campo

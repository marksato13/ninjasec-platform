from pydantic import Field

from app.common.schemas.base import ORMModel


class LoginRequest(ORMModel):
    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=6, max_length=128)


class GoogleLoginRequest(ORMModel):
    # ID token JWT que entrega Google Identity Services en el navegador
    # (respuesta "credential" del boton "Sign in with Google").
    credential: str


class GoogleConfigResponse(ORMModel):
    enabled: bool
    client_id: str = ""


class CurrentUser(ORMModel):
    id: int
    organization_id: int
    email: str
    role: str
    full_name: str
    must_change_password: bool = False
    # Viaja con el usuario y no en una llamada aparte: la cabecera lo pinta en
    # cuanto carga, y pedirlo después haría parpadear el avatar en cada vista.
    avatar_url: str | None = None


class LoginResponse(ORMModel):
    access_token: str
    token_type: str = "bearer"
    redirect_to: str
    # Admite None porque `avatar_url` viaja aqui y puede no haberla: quien no
    # ha elegido foto ni dibujo se pinta con sus iniciales.
    user: dict[str, str | int | None]

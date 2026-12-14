from typing import Annotated

from pydantic import Field, StringConstraints, field_validator

from app.common.schemas.base import ORMModel


Empresa = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
RazonSocial = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Ruc = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^(\d{11})?$")]


class _DatosLegales(ORMModel):
    legal_name: RazonSocial | None = None
    tax_id: Ruc | None = None

    @field_validator("legal_name", "tax_id")
    @classmethod
    def _vacio_es_nulo(cls, v):
        return v or None


class ClientRead(ORMModel):
    id: int
    organization_id: int
    company_name: str
    legal_name: str | None = None
    tax_id: str | None = None
    commercial_status: str
    sector: str | None = None
    size: str | None = None
    city: str | None = None
    country: str | None = None
    notes: str | None = None
    devices_count: int = 0
    open_tickets_count: int = 0
    service_families: list[str | None] | None = None


class ClientAccessRead(ORMModel):
    client_id: int
    user_id: int
    full_name: str
    email: str
    position_title: str | None = None
    access_level: str | None = None
    phone: str | None = None


class ClientAccessCandidate(ORMModel):
    user_id: int
    full_name: str
    email: str


class ClientAccessCreate(ORMModel):
    user_id: int
    position_title: str | None = Field(default=None, max_length=120)


class ClientCreate(_DatosLegales):
    organization_id: int
    company_name: str
    commercial_status: str = "prospect"
    sector: str | None = None
    size: str | None = None
    city: str | None = None
    country: str | None = None
    notes: str | None = None


class ClientUpdate(_DatosLegales):
    company_name: Empresa | None = None
    commercial_status: str | None = None
    sector: str | None = None
    size: str | None = None
    city: str | None = None
    country: str | None = None
    notes: str | None = None

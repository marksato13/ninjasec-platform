from datetime import date, datetime
from typing import Annotated

from pydantic import StringConstraints

from app.common.schemas.base import ORMModel


class ProjectRead(ORMModel):
    id: int
    organization_id: int
    client_id: int | None = None
    project_type_id: int | None = None
    area_id: int | None = None
    service_id: int | None = None
    product_id: int | None = None
    name: str
    status: str
    description: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    budget_label: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class ProjectCreate(ORMModel):
    organization_id: int
    # Sin cliente es un proyecto interno: nadie lo ve en el portal hasta asignarlo.
    client_id: int | None = None
    project_type_id: int
    service_id: int | None = None
    product_id: int | None = None
    name: str
    description: str | None = None
    status: str = "planning"
    start_date: date | None = None
    end_date: date | None = None
    budget_label: str | None = None
    area_id: int | None = None


class ProjectClientAssign(ORMModel):
    client_id: int


class ProjectUpdate(ORMModel):
    """Solo se tocan los campos enviados. El cliente no se cambia aquí."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)] | None = None
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=255)] | None = None
    status: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    budget_label: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = None
    project_type_id: int | None = None
    area_id: int | None = None
    service_id: int | None = None
    product_id: int | None = None

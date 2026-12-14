from datetime import date, datetime

from pydantic import Field, ValidationInfo, field_validator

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
    line_id: int | None = None
    line_name: str | None = None
    line_family: str | None = None
    can_manage_team: bool = False
    admin_summary: str | None = None


class ProjectSummary(ORMModel):
    name: str
    summary: str


class ProjectCreate(ORMModel):
    admin_summary: str | None = Field(default=None, max_length=240)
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

    admin_summary: str | None = Field(default=None, max_length=240)

    name: str | None = None
    description: str | None = None
    status: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    budget_label: str | None = None
    project_type_id: int | None = None
    area_id: int | None = None
    service_id: int | None = None
    product_id: int | None = None

    @field_validator("name", "description", "budget_label")
    @classmethod
    def _cabe_en_la_columna(cls, v: str | None, info: ValidationInfo) -> str | None:
        # Sin el límite, PostgreSQL rechaza el exceso con un 500. Vacío es nulo.
        v = (v or "").strip() or None
        limite = {"name": 160, "description": 255, "budget_label": 80}[info.field_name]
        if v and len(v) > limite:
            raise ValueError(f"Admite {limite} caracteres")
        return v

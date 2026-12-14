from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.common.schemas.base import ORMModel


class ProductRead(ORMModel):
    id: int
    organization_id: int
    area_id: int | None = None
    name: str
    slug: str
    summary: str | None = None
    is_active: bool
    created_at: datetime | None = None


class _ProductFields(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    area_id: int | None = Field(default=None, strict=True, gt=0)
    summary: str | None = Field(default=None, max_length=255)

    @field_validator("summary")
    @classmethod
    def normalize_summary(cls, value: str | None) -> str | None:
        return value or None


class ProductCreate(_ProductFields):
    name: str = Field(min_length=2, max_length=140)


class ProductUpdate(_ProductFields):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    is_active: bool | None = None
    confirm_deactivation: bool = False

    @model_validator(mode="after")
    def validate_patch(self) -> "ProductUpdate":
        fields = self.model_fields_set
        if not fields.difference({"confirm_deactivation"}):
            raise ValueError("Indica al menos un campo para actualizar")
        if any(getattr(self, field) is None for field in fields & {"name", "is_active"}):
            raise ValueError("El nombre y el estado no pueden ser nulos")
        return self

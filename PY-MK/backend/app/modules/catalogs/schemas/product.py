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


class ProductEdit(_ProductFields):
    name: str | None = Field(default=None, min_length=2, max_length=140)

    @model_validator(mode="after")
    def validate_patch(self) -> "ProductEdit":
        if not self.model_fields_set:
            raise ValueError("Indica al menos un campo para actualizar")
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("El nombre no puede ser nulo")
        return self


class ProductUpdate(BaseModel):
    is_active: bool
    confirm_deactivation: bool = False

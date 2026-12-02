from datetime import datetime

from pydantic import BaseModel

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


class ProductUpdate(BaseModel):
    is_active: bool
    confirm_deactivation: bool = False

from datetime import datetime
from typing import Literal

from pydantic import EmailStr, Field, StrictBool

from app.common.schemas.base import ORMModel


class JobApplicationRead(ORMModel):
    id: int
    full_name: str
    email: str
    status: str
    desired_role: str | None = None
    phone: str | None = None
    skills_summary: str | None = None
    cv_url: str | None = None
    portfolio_url: str | None = None
    source: str | None = None
    line_id: int | None = None
    created_at: datetime | None = None


class JobApplicationListItem(JobApplicationRead):
    review_count: int
    average_score: float | None


class JobApplicationCreate(ORMModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=50)
    desired_role: str | None = Field(default=None, max_length=100)
    skills_summary: str | None = Field(default=None, min_length=5, max_length=1000)
    cv_url: str | None = Field(default=None, max_length=255)
    portfolio_url: str | None = Field(default=None, max_length=255)
    source: str | None = Field(default=None, max_length=80)


class JobApplicationUpdate(ORMModel):
    status: str
    notify_candidate: StrictBool = False
    expected_status: str | None = None


class JobApplicationStatusResult(JobApplicationRead):
    notification_status: Literal["not_requested", "unchanged", "sent", "failed"] = "not_requested"

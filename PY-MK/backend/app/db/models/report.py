from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time_utils import utcnow
from app.db.base import Base


AUTO_TEMPLATE = "ninjatech:export:v1"


class Report(Base):
    __tablename__ = "reports"

    __table_args__ = (
        Index("ix_reports_org", "organization_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(
        ForeignKey("organizations.id"), nullable=False
    )
    client_id: Mapped[int | None] = mapped_column(
        ForeignKey("clients.id"), nullable=True
    )
    integration_id: Mapped[int | None] = mapped_column(
        ForeignKey("integrations.id"), nullable=True
    )
    device_id: Mapped[int | None] = mapped_column(
        ForeignKey("devices.id"), nullable=True
    )
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    report_type: Mapped[str] = mapped_column(String(80), nullable=False)
    template_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    definition_json: Mapped[str | None] = mapped_column(String(3000), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    organization = relationship("Organization", back_populates="reports")
    client = relationship("Client", back_populates="reports")
    integration = relationship("Integration", back_populates="reports")
    device = relationship("Device", back_populates="reports")
    created_by_user = relationship("User", back_populates="created_reports")
    runs = relationship("ReportRun", back_populates="report")

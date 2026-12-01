from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.time_utils import utcnow
from app.db.base import Base
from app.db.models.enums import LeadStatus


class Lead(Base):
    __tablename__ = "leads"

    __table_args__ = (
        Index("ix_leads_status", "status"),
        Index("ix_leads_org", "organization_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    line_id: Mapped[int | None] = mapped_column(ForeignKey("business_lines.id"), nullable=True, index=True)
    # Migracion 20261127_01. Un lead publico es de la organizacion duena del sitio.
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    company_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    contact_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(180), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    interest_area: Mapped[str | None] = mapped_column(String(120), nullable=True)
    message: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    status: Mapped[LeadStatus] = mapped_column(
        Enum(LeadStatus, name="lead_status_enum"), default=LeadStatus.NEW
    )
    source: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # Al convertir el lead en cliente queda enlazado: es lo que impide convertirlo dos veces.
    converted_client_id: Mapped[int | None] = mapped_column(ForeignKey("clients.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

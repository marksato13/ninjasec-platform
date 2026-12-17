from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time_utils import utcnow
from app.db.base import Base
from app.db.models.enums import ClientStatus


class Client(Base):
    __tablename__ = "clients"

    __table_args__ = (
        Index("ix_clients_org", "organization_id"),
        CheckConstraint("risk_threshold BETWEEN 1 AND 25", name="risk_threshold"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(
        ForeignKey("organizations.id"), nullable=False
    )
    company_name: Mapped[str] = mapped_column(String(160), nullable=False)
    legal_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    tax_id: Mapped[str | None] = mapped_column(String(11), nullable=True)
    commercial_status: Mapped[ClientStatus] = mapped_column(
        Enum(ClientStatus, name="client_status_enum"), default=ClientStatus.PROSPECT
    )
    sector: Mapped[str | None] = mapped_column(String(120), nullable=True)
    size: Mapped[str | None] = mapped_column(String(50), nullable=True)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    country: Mapped[str | None] = mapped_column(String(80), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    risk_threshold: Mapped[int | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, onupdate=utcnow
    )

    organization = relationship("Organization", back_populates="clients")
    client_profiles = relationship("ClientProfile", back_populates="client")
    projects = relationship("Project", back_populates="client")
    integrations = relationship("Integration", back_populates="client")
    reports = relationship("Report", back_populates="client")
    service_requests = relationship("ServiceRequest", back_populates="client")
    sites = relationship("ClientSite", back_populates="client")
    contacts = relationship("ClientContact", back_populates="client")
    client_services = relationship("ClientService", back_populates="client")
    security_reviews = relationship("SecurityReview", back_populates="client")
    support_tickets = relationship("SupportTicket", back_populates="client")

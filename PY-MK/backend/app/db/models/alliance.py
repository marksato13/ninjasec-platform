"""Registros de colaboración y liquidación por proyecto."""

from sqlalchemy import JSON, CheckConstraint, ForeignKey, Index, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AlliancePartner(Base):
    __tablename__ = "alliance_partners"
    __table_args__ = (UniqueConstraint("organization_id", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    name: Mapped[str] = mapped_column(String(120))


class AllianceAssignment(Base):
    __tablename__ = "alliance_assignments"
    __table_args__ = (UniqueConstraint("organization_id", "project_id", "partner_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    partner_id: Mapped[int] = mapped_column(ForeignKey("alliance_partners.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))


class AllianceDelivery(Base):
    __tablename__ = "alliance_deliveries"

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    assignment_id: Mapped[int] = mapped_column(ForeignKey("alliance_assignments.id"))
    title: Mapped[str] = mapped_column(String(160))
    shared: Mapped[bool]


class AllianceSettlement(Base):
    __tablename__ = "alliance_settlements"
    __table_args__ = (
        UniqueConstraint("organization_id", "assignment_id", "concept"),
        CheckConstraint("amount_minor > 0", name="positive_amount"),
        CheckConstraint("currency IN ('PEN', 'USD')", name="supported_currency"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    assignment_id: Mapped[int] = mapped_column(ForeignKey("alliance_assignments.id"))
    concept: Mapped[str] = mapped_column(String(160))
    amount_minor: Mapped[int]
    currency: Mapped[str] = mapped_column(String(3))


class AllianceProfitAgreement(Base):
    __tablename__ = "alliance_profit_agreements"
    __table_args__ = (
        UniqueConstraint("organization_id", "project_id", "period", "version"),
        Index(
            "uq_alliance_profit_confirmed", "organization_id", "project_id", "period",
            unique=True, postgresql_where=text("snapshot IS NOT NULL"),
            sqlite_where=text("snapshot IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    period: Mapped[str] = mapped_column(String(7))
    version: Mapped[int]
    terms: Mapped[dict] = mapped_column(JSON)
    snapshot: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))

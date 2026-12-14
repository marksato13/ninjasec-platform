from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, Numeric
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time_utils import utcnow
from app.db.base import Base


class OrganizationAlertThreshold(Base):
    __tablename__ = "organization_alert_thresholds"
    __table_args__ = (
        CheckConstraint("overdue_days > 0", name="overdue_days_positive"),
        CheckConstraint("no_review_days > 0", name="no_review_days_positive"),
    )

    organization_id: Mapped[int] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True
    )
    overdue_days: Mapped[int] = mapped_column(Integer, nullable=False, default=7)
    no_review_days: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    quote_limit_pen: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    quote_limit_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, onupdate=utcnow
    )

    organization = relationship("Organization", back_populates="alert_thresholds")

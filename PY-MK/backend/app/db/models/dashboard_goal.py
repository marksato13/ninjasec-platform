"""Una preferencia individual por rol, indicador y filtro de línea."""

from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DashboardGoal(Base):
    __tablename__ = "dashboard_goals"
    __table_args__ = (
        UniqueConstraint("organization_id", "user_id", "role_code", "metric", "scope",
                         name="uq_dashboard_goals_identity"),
        CheckConstraint("target BETWEEN 0 AND 999999", name="dashboard_target_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    role_code: Mapped[str] = mapped_column(String(24))
    metric: Mapped[str] = mapped_column(String(16))
    scope: Mapped[str] = mapped_column(String(8))
    target: Mapped[int]

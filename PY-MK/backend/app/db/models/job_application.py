from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String, event, inspect, select
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.time_utils import utcnow
from app.db.base import Base
from app.db.models.enums import JobApplicationStatus


class JobApplication(Base):
    __tablename__ = "job_applications"
    __table_args__ = (Index("ix_job_applications_org", "organization_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(180), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    desired_role: Mapped[str | None] = mapped_column(String(100), nullable=True)
    skills_summary: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    cv_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    portfolio_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[JobApplicationStatus] = mapped_column(
        Enum(JobApplicationStatus, name="job_application_status_enum"),
        default=JobApplicationStatus.NEW,
    )
    source: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # Sin línea solo la ve quien lo ve todo.
    line_id: Mapped[int | None] = mapped_column(ForeignKey("business_lines.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    assignments = relationship("ApplicationAssignment", back_populates="application")
    reviews = relationship("ApplicationReview", back_populates="application")
    notes = relationship("ApplicationNote", back_populates="application")
    attachments = relationship("ApplicationAttachment", back_populates="application")
    events = relationship("ApplicationEvent", back_populates="application")
    hired_collaborator_profile = relationship(
        "CollaboratorProfile", back_populates="source_application", uselist=False
    )


@event.listens_for(JobApplication, "before_insert")
@event.listens_for(JobApplication, "before_update")
def _misma_organizacion(_mapper, conexion, fila) -> None:
    """La línea es de la misma organización que la postulación."""
    attrs = inspect(fila).attrs
    if fila.line_id is None or not any(attrs[c].history.has_changes() for c in ("line_id", "organization_id")):
        return
    lineas = Base.metadata.tables["business_lines"]
    org = conexion.scalar(select(lineas.c.organization_id).where(lineas.c.id == fila.line_id))
    if org is not None and org != fila.organization_id:
        raise ValueError("La postulación y su línea deben ser de la misma organización")

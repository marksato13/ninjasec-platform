from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, event, select
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class Device(Base):
    __tablename__ = "devices"

    __table_args__ = (
        Index("ix_devices_integration", "integration_id"),
        Index("ix_devices_site", "site_id"),
        Index("ix_devices_org", "organization_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    integration_id: Mapped[int | None] = mapped_column(
        ForeignKey("integrations.id"), nullable=True
    )
    hostname: Mapped[str] = mapped_column(String(150), nullable=False)
    vendor: Mapped[str | None] = mapped_column(String(80), nullable=True)
    model: Mapped[str | None] = mapped_column(String(80), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    device_type: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="unknown")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Campos de inventario
    site_id: Mapped[int | None] = mapped_column(
        ForeignKey("client_sites.id"), nullable=True
    )
    asset_tag: Mapped[str | None] = mapped_column(String(100), nullable=True)
    serial_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    device_owner: Mapped[str | None] = mapped_column(String(160), nullable=True)
    # ISO 27001 A.8 / NIST CSF ID.AM — campos P1
    criticality: Mapped[str | None] = mapped_column(String(20), nullable=True)
    data_classification: Mapped[str | None] = mapped_column(String(20), nullable=True)
    responsible_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"), nullable=True
    )

    integration = relationship("Integration", back_populates="devices")
    reports = relationship("Report", back_populates="device")
    snapshots = relationship("CollectionSnapshot", back_populates="device")
    site = relationship("ClientSite", back_populates="devices")
    support_tickets = relationship("SupportTicket", back_populates="device")
    responsible_user = relationship("User", foreign_keys=[responsible_user_id])


@event.listens_for(Device, "before_insert")
def _poner_organizacion(_mapper, conexion, equipo) -> None:
    """Sin organización explícita, la de su integración o la del cliente de su sede."""
    if equipo.organization_id is not None:
        return
    t = Base.metadata.tables
    if equipo.integration_id is not None:
        i = t["integrations"]
        equipo.organization_id = conexion.scalar(select(i.c.organization_id).where(i.c.id == equipo.integration_id))
    elif equipo.site_id is not None:
        s, c = t["client_sites"], t["clients"]
        equipo.organization_id = conexion.scalar(
            select(c.c.organization_id).join(s, s.c.client_id == c.c.id).where(s.c.id == equipo.site_id))

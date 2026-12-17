from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Index, String, event, inspect, select
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.db.catalog_matching import unique_catalog_device


class Device(Base):
    __tablename__ = "devices"

    __table_args__ = (
        Index("ix_devices_integration", "integration_id"),
        Index("ix_devices_site", "site_id"),
        Index("ix_devices_org", "organization_id"),
        Index("ix_devices_catalog_device_id", "catalog_device_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), nullable=False)
    integration_id: Mapped[int | None] = mapped_column(
        ForeignKey("integrations.id"), nullable=True
    )
    catalog_device_id: Mapped[int | None] = mapped_column(
        ForeignKey("catalog_devices.id", ondelete="RESTRICT"), nullable=True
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
    warranty_expires_at: Mapped[date | None] = mapped_column(Date, nullable=True)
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


def _organizaciones(conexion, equipo) -> set[int]:
    """Las de su integración y del cliente de su sede."""
    t, salida = Base.metadata.tables, set()
    if equipo.integration_id is not None:
        i = t["integrations"]
        salida.add(conexion.scalar(select(i.c.organization_id).where(i.c.id == equipo.integration_id)))
    if equipo.site_id is not None:
        s, c = t["client_sites"], t["clients"]
        salida.add(conexion.scalar(
            select(c.c.organization_id).join(s, s.c.client_id == c.c.id).where(s.c.id == equipo.site_id)))
    return salida - {None}


def _comprobar(conexion, equipo) -> None:
    if _organizaciones(conexion, equipo) - {equipo.organization_id}:
        raise ValueError("El equipo, su integración y su sede deben ser de la misma organización")


@event.listens_for(Device, "before_insert")
def _al_crear(_mapper, conexion, equipo) -> None:
    """Vincular el modelo; deducir la organización cuando todavía no está indicada."""
    equipo.catalog_device_id = unique_catalog_device(conexion, equipo.vendor, equipo.model)
    if equipo.organization_id is None:
        orgs = _organizaciones(conexion, equipo)
        if len(orgs) == 1:
            equipo.organization_id = orgs.pop()
            return
    _comprobar(conexion, equipo)


@event.listens_for(Device, "before_update")
def _al_cambiar(_mapper, conexion, equipo) -> None:
    attrs = inspect(equipo).attrs
    if any(attrs[field].history.has_changes() for field in ("vendor", "model")):
        equipo.catalog_device_id = unique_catalog_device(conexion, equipo.vendor, equipo.model)
    if any(attrs[c].history.has_changes() for c in ("organization_id", "integration_id", "site_id")):
        _comprobar(conexion, equipo)

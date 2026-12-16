"""29-P3. Cruce de inventario de solo lectura, sin consultar los equipos ni el fabricante."""

from calendar import monthrange
from datetime import date
from re import fullmatch
from typing import Literal
from urllib.parse import urlsplit

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.common.alcance import clientes_visibles, condicion_equipos
from app.common.modulos_persona import apagados
from app.db.models.catalog_device import CatalogDevice
from app.db.models.catalog_device_link import CatalogDeviceLink
from app.db.models.client import Client
from app.db.models.client_site import ClientSite
from app.db.models.device import Device
from app.db.models.integration import Integration
from app.modules.alerts.services.refresh import INACTIVE

RenewalStatus = Literal["expired", "upcoming", "current", "unverified", "ambiguous", "unmatched"]


class RenewalItem(BaseModel):
    device_id: int
    hostname: str
    brand: str | None
    model: str | None
    catalog_id: int | None
    eol_date: date | None
    notice_url: str | None
    status: RenewalStatus


class RenewalReport(BaseModel):
    client_id: int
    client_name: str
    as_of: date
    horizon: date
    items: list[RenewalItem]


def six_months_after(today: date) -> date:
    """Seis meses calendario. Usar el último día si el mes destino es más corto."""
    years, month_index = divmod(today.month - 1 + 6, 12)
    year, month = today.year + years, month_index + 1
    return date(year, month, min(today.day, monthrange(year, month)[1]))


def _valid_notice(url: str) -> bool:
    if "\\" in url or any(ch.isspace() or ord(ch) < 32 for ch in url):
        return False
    try:
        link = urlsplit(url)
        # El panel solo ofrece vínculos web con dominio, sin direcciones locales o credenciales.
        host = (link.hostname or "").removesuffix(".")
        if "." not in host or host.endswith(".localhost") or "%" in host:
            return False
        if fullmatch(r"(?:[0-9]+|0x[0-9a-f]*)", host.rsplit(".", 1)[-1]):
            return False
        return (
            link.scheme in {"https", "http"} and link.username is None and link.password is None
            and (link.port is None or link.port > 0)
            and all(fullmatch(r"[a-z0-9-]+", label) for label in host.split("."))
        )
    except ValueError:
        return False


def _notices(db: Session, ids: set[int]) -> dict[int, str]:
    sources = {}
    if ids:
        stmt = (
            select(CatalogDeviceLink.catalog_device_id, CatalogDeviceLink.url)
            .where(CatalogDeviceLink.catalog_device_id.in_(ids), CatalogDeviceLink.link_type == "eol_notice")
            .order_by(CatalogDeviceLink.id.desc())
        )
        for key, url in db.execute(stmt):
            if key not in sources and _valid_notice(url):
                sources[key] = url
    return sources


def renewal_items(
    db: Session, user, client_id: int | None, today: date, *, alerts_only: bool = False,
) -> list[RenewalItem]:
    horizon = six_months_after(today)
    brand = func.lower(func.trim(CatalogDevice.brand))
    model = func.lower(func.trim(CatalogDevice.model))
    # Agrupar antes del cruce evita falsear el total de equipos si hay modelos homónimos.
    catalog = (
        select(brand.label("brand"), model.label("model"), func.count().label("matches"),
               func.min(CatalogDevice.id).label("ref"), func.min(CatalogDevice.eol_date).label("eol"))
        .where(brand != "", model != "")
        .group_by(brand, model).subquery()
    )
    matches, ref, eol = catalog.c.matches, catalog.c.ref, catalog.c.eol
    stmt = (
        select(Device.id, Device.hostname, Device.vendor, Device.model, matches, ref, eol)
        .select_from(Device)
        .outerjoin(Integration, Device.integration_id == Integration.id)
        .outerjoin(ClientSite, Device.site_id == ClientSite.id)
        .outerjoin(catalog, and_(func.lower(func.trim(Device.vendor)) == catalog.c.brand,
                                 func.lower(func.trim(Device.model)) == catalog.c.model))
        .where(condicion_equipos(user), Device.status.notin_(INACTIVE))
    )
    if client_id is not None:
        # Si la sede y la integración discrepan, no atribuir el equipo a un cliente por error.
        stmt = stmt.where(
            or_(Integration.client_id == client_id, ClientSite.client_id == client_id),
            or_(Integration.client_id.is_(None), Integration.client_id == client_id),
            or_(ClientSite.client_id.is_(None), ClientSite.client_id == client_id),
        )
    if alerts_only:
        stmt = stmt.where(matches == 1, eol <= horizon)
    rows = db.execute(stmt.order_by(Device.id)).all()
    sources = _notices(db, {row.ref for row in rows if row.matches == 1})
    items = []
    for device_id, name, vendor, model_name, count, key, end in rows:
        status: RenewalStatus
        if not count:
            status = "unmatched"
        elif count > 1:
            status = "ambiguous"
        elif end is None or key not in sources:
            status = "unverified"
        elif end <= today:
            status = "expired"
        elif end <= horizon:
            status = "upcoming"
        else:
            status = "current"
        if alerts_only and status not in ("expired", "upcoming"):
            continue
        items.append(RenewalItem(
            device_id=device_id, hostname=name, brand=vendor, model=model_name,
            catalog_id=key if count == 1 else None,
            eol_date=end if count == 1 else None,
            notice_url=sources.get(key) if count == 1 else None, status=status,
        ))
    return items


def renewal_report(db: Session, user, client_id: int, today: date) -> RenewalReport:
    if {"devices", "catalog-devices"} & apagados(db, user):
        raise HTTPException(status_code=403, detail="Requiere acceso a Dispositivos y Catálogo de equipos.")
    client = db.scalar(select(Client).where(Client.id == client_id, Client.id.in_(clientes_visibles(user))))
    if client is None:
        raise HTTPException(status_code=404, detail="Cliente no encontrado.")
    return RenewalReport(
        client_id=client.id, client_name=client.company_name, as_of=today, horizon=six_months_after(today),
        items=renewal_items(db, user, client.id, today),
    )

"""Evidencia agregada de las configuraciones guardadas desde Topología."""

from itertools import groupby
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.common.accesos import de_persona
from app.common.alcance import ve_cliente
from app.common.filtro_lineas import limite
from app.db.models.device import Device
from app.db.models.device_config import DeviceConfig
from app.db.models.enums import RoleCode
from app.modules.devices.services.inventory_scope import inventory_devices


class ParsedInterface(BaseModel):
    name: str
    adminStatus: Literal["up", "down"]
    description: str | None = None
    ipAddress: str | None = None
    subnetMask: str | None = None
    mode: Literal["trunk", "access", "routed"] | None = None
    accessVlan: int | None = None
    nativeVlan: int | None = None
    allowedVlans: str | None = None


class ParsedVlan(BaseModel):
    id: int
    name: str | None = None


class ParsedRoute(BaseModel):
    destination: str
    mask: str
    nextHop: str


class TopologySnapshot(BaseModel):
    vendor: Literal["cisco_ios"]
    interfaces: list[ParsedInterface]
    vlans: list[ParsedVlan]
    staticRoutes: list[ParsedRoute]

    def signature(self) -> tuple[list[str], ...]:
        return tuple(
            sorted(entry.model_dump_json() for entry in section)
            for section in (self.interfaces, self.vlans, self.staticRoutes)
        )


class ConfigurationEvidence(BaseModel):
    client_id: int
    total_devices: int = 0
    with_configuration: int = 0
    with_valid_latest: int = 0
    comparable: int = 0
    changed: int = 0
    invalid_latest: int = 0


def _snapshot_signature(vendor: str, parsed_json: str) -> tuple[list[str], ...] | None:
    if vendor != "cisco_ios":
        return None
    try:
        snapshot = TopologySnapshot.model_validate_json(parsed_json, strict=True)
    except ValidationError:
        return None
    if not (snapshot.interfaces or snapshot.vlans or snapshot.staticRoutes):
        return None
    return snapshot.signature()


def get_configuration_evidence(db: Session, user, client_id: int) -> ConfigurationEvidence:
    if user.role != RoleCode.SUPER_ADMIN.value:
        access = de_persona(db, user).modulos
        if any(access[code].level not in {"read", "write"} for code in ("sgsi", "devices")):
            raise HTTPException(403, "La evidencia requiere acceso de lectura a Gestión SGSI y Dispositivos.")
    if not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente no encontrado.")

    devices = inventory_devices(client_id, user.organization_id).with_only_columns(Device.id).order_by(None)
    if (scope := limite(db)) is not None:
        devices = devices.where(scope.condicion("devices", Device))
    visible = devices.cte("visible_configuration_devices")
    ranked = (
        select(
            DeviceConfig.id, DeviceConfig.device_id,
            func.row_number().over(
                partition_by=DeviceConfig.device_id,
                order_by=(DeviceConfig.uploaded_at.desc(), DeviceConfig.id.desc()),
            ).label("position"),
        )
        .join(visible, visible.c.id == DeviceConfig.device_id)
        .subquery()
    )
    query = (
        select(visible.c.id, DeviceConfig.id, DeviceConfig.vendor_detected, DeviceConfig.parsed_json)
        .outerjoin(ranked, and_(ranked.c.device_id == visible.c.id, ranked.c.position <= 2))
        .outerjoin(DeviceConfig, DeviceConfig.id == ranked.c.id)
        .order_by(visible.c.id, ranked.c.position)
        .execution_options(yield_per=100)
    )

    evidence = ConfigurationEvidence(client_id=client_id)
    for _, rows in groupby(db.execute(query), key=lambda row: row[0]):
        evidence.total_devices += 1
        versions = [_snapshot_signature(vendor, parsed) for _, config_id, vendor, parsed in rows if config_id is not None]
        if not versions:
            continue
        evidence.with_configuration += 1
        latest = versions[0]
        if latest is None:
            evidence.invalid_latest += 1
            continue
        evidence.with_valid_latest += 1
        if len(versions) == 2 and versions[1] is not None:
            evidence.comparable += 1
            evidence.changed += int(latest != versions[1])
    return evidence

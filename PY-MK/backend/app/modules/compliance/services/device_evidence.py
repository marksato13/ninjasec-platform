"""Proyecta las evidencias de inventario sin alterar la declaración del cliente."""

from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.common.accesos import de_persona
from app.common.alcance import ve_cliente
from app.common.filtro_lineas import limite
from app.db.models.device import Device
from app.db.models.enums import RoleCode
from app.modules.devices.services.inventory_scope import inventory_devices

Classification = Literal["public", "internal", "confidential", "restricted"]
CLASSIFICATIONS = ("public", "internal", "confidential", "restricted")
DETAIL_LIMIT = 100


class DeviceEvidenceItem(BaseModel):
    device_id: int
    hostname: str
    has_owner: bool
    data_classification: Classification | None


class ClassificationDistribution(BaseModel):
    public: int = 0
    internal: int = 0
    confidential: int = 0
    restricted: int = 0


class DeviceEvidence(BaseModel):
    client_id: int
    total: int = 0
    with_owner: int = 0
    classified: int = 0
    distribution: ClassificationDistribution
    items: list[DeviceEvidenceItem]


def get_device_evidence(db: Session, user, client_id: int) -> DeviceEvidence:
    if user.role != RoleCode.SUPER_ADMIN.value:
        access = de_persona(db, user).modulos
        if any(access[code].level not in {"read", "write"} for code in ("sgsi", "devices")):
            raise HTTPException(403, "La evidencia requiere acceso a Gestión SGSI y Dispositivos.")
    if not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente no encontrado.")

    classification = func.lower(func.trim(Device.data_classification))
    normalized = case((classification.in_(CLASSIFICATIONS), classification), else_=None)
    has_owner = func.coalesce(func.trim(Device.device_owner), "") != ""
    counts = [
        func.count(case((normalized == name, 1))).over().label(name)
        for name in CLASSIFICATIONS
    ]
    query = inventory_devices(client_id, user.organization_id).with_only_columns(
        Device.id.label("device_id"), Device.hostname, has_owner.label("has_owner"),
        normalized.label("data_classification"), func.count().over().label("total"),
        func.count(case((has_owner, 1))).over().label("with_owner"),
        *counts,
    )
    if (scope := limite(db)) is not None:
        query = query.where(scope.condicion("devices", Device))
    rows = db.execute(query.limit(DETAIL_LIMIT)).mappings().all()
    first = rows[0] if rows else {}
    distribution = {name: first.get(name, 0) for name in CLASSIFICATIONS}
    return DeviceEvidence(
        client_id=client_id,
        total=first.get("total", 0),
        with_owner=first.get("with_owner", 0),
        classified=sum(distribution.values()),
        distribution=ClassificationDistribution(**distribution),
        items=[DeviceEvidenceItem(
            device_id=row["device_id"], hostname=row["hostname"],
            has_owner=row["has_owner"], data_classification=row["data_classification"],
        ) for row in rows],
    )

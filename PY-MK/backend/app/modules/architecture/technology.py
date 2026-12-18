"""Sincroniza la capa de tecnología desde los registros del cliente del modelo."""

import json

from sqlalchemy import select

from app.db.models.architecture import ArchitectureElement, ArchitectureRelationship
from app.db.models.client_service import ClientService
from app.db.models.client_site import ClientSite
from app.db.models.device import Device
from app.db.models.device_connection import DeviceConnection
from app.db.models.integration import Integration
from app.db.models.service import Service
from app.modules.architecture.schemas import TechnologySyncResult
from app.modules.audit.services.audit_service import AuditService
from app.modules.devices.services.inventory_scope import inventory_devices

NETWORK_TYPES = {"firewall", "router", "switch"}
FLOW_TYPES = {"vpn", "tunnel", "logical", "flow"}


def is_inventory_element(element: ArchitectureElement) -> bool:
    return (element.properties_json or {}).get("inventory_sync") is True


def sync_technology(db, user, model) -> TechnologySyncResult:
    result = TechnologySyncResult()
    managed = {
        (item.source_module, item.source_id): item
        for item in model.elements if is_inventory_element(item)
    }

    def upsert(existing, model_type, identity, values):
        if existing is None:
            existing = model_type(model_id=model.id, **identity, **values)
            db.add(existing)
            result.created += 1
        elif any(getattr(existing, key) != value for key, value in values.items()):
            for key, value in values.items():
                setattr(existing, key, value)
            result.updated += 1
        else:
            result.unchanged += 1
        return existing

    def element(module, source_id, kind, name):
        ref = str(source_id)
        return upsert(
            managed.get((module, ref)), ArchitectureElement,
            {"source_module": module, "source_id": ref},
            {"layer": "technology", "element_type": kind, "name": name, "properties_json": {"inventory_sync": True}},
        )

    client_id, org_id = model.client_id, user.organization_id
    nodes = {}
    for device_id, hostname, raw_type in db.execute(inventory_devices(client_id, org_id).with_only_columns(
        Device.id, Device.hostname, Device.device_type
    )):
        kind = (raw_type or "").strip().lower()
        if kind == "server" or kind in NETWORK_TYPES:
            nodes[device_id] = element("devices", device_id, "Node" if kind == "server" else "Device", hostname)
        if kind in NETWORK_TYPES:
            element("device_networks", device_id, "CommunicationNetwork", f"Red de {hostname}")

    sources = (
        ("client_sites", "Location", select(ClientSite.id, ClientSite.name).where(ClientSite.client_id == client_id)),
        ("integrations", "SystemSoftware", select(Integration.id, Integration.name).where(
            Integration.organization_id == org_id, Integration.client_id == client_id)),
        ("services", "TechnologyService", select(Service.id, Service.title).join(
            ClientService, ClientService.service_id == Service.id).where(
            Service.organization_id == org_id, ClientService.client_id == client_id).distinct()),
    )
    for module, kind, query in sources:
        for source_id, name in db.execute(query):
            element(module, source_id, kind, name)

    db.flush()
    if nodes:
        existing = {rel.source_connection_id: rel for rel in model.relationships if rel.source_connection_id is not None}
        connections = select(DeviceConnection).where(
            DeviceConnection.source_device_id.in_(nodes), DeviceConnection.target_device_id.in_(nodes)
        ).order_by(DeviceConnection.id)
        for link in db.scalars(connections):
            upsert(
                existing.get(link.id), ArchitectureRelationship, {"source_connection_id": link.id},
                {"source_element_id": nodes[link.source_device_id].id,
                 "target_element_id": nodes[link.target_device_id].id,
                 "relationship_type": "flow" if link.link_type.strip().lower() in FLOW_TYPES else "association",
                 "label": link.link_type},
            )

    if result.created or result.updated:
        AuditService(db).record(
            org_id, "architecture_model.technology_synced", "ArchitectureModel", str(model.id),
            user.id, metadata_json=json.dumps(result.model_dump()),
        )
    return result

"""Equipos activos que pertenecen inequívocamente al cliente."""

from sqlalchemy import and_, or_, select

from app.db.models.client_site import ClientSite
from app.db.models.device import Device
from app.db.models.integration import Integration
from app.modules.alerts.services.refresh import INACTIVE


def inventory_devices(client_id: int, organization_id: int):
    # Las tablas de procedencia permiten detectar una sede o integración
    # contradictoria incluso si la vista del usuario oculta esa otra fila.
    site = ClientSite.__table__.alias("origin_site")
    integration = Integration.__table__.alias("origin_integration")
    return (
        select(Device)
        .outerjoin(site, site.c.id == Device.site_id)
        .outerjoin(integration, integration.c.id == Device.integration_id)
        .where(
            Device.organization_id == organization_id,
            Device.status.notin_(INACTIVE),
            or_(site.c.client_id == client_id, integration.c.client_id == client_id),
            or_(Device.site_id.is_(None), site.c.client_id == client_id),
            or_(Device.integration_id.is_(None), and_(
                integration.c.organization_id == organization_id,
                or_(integration.c.client_id.is_(None), integration.c.client_id == client_id),
            )),
        )
        .order_by(Device.id)
    )

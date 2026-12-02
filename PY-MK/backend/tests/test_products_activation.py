"""Activación y baja lógica de productos del catálogo (20-P-04)."""

import json

import pytest

from app.db.models.audit_log import AuditLog
from app.db.models.organization import Organization
from app.db.models.product import Product
from app.db.models.project import Project

API = "/api/v1/products"


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def product(db, seed_data, request):
    item = Product(
        organization_id=seed_data["org"].id,
        name="Producto para gestionar",
        slug=request.node.name,
    )
    db.add(item)
    db.commit()
    return item


def test_desactivar_producto_en_uso_requiere_confirmacion_y_registra_auditoria(
    db, http_client, admin_token, seed_data, product
):
    headers = _auth(admin_token)
    url = f"{API}/{product.id}"
    project = Project(
        organization_id=product.organization_id,
        name="Proyecto con producto",
        product_id=product.id,
    )
    db.add(project)
    db.commit()

    usage = http_client.get(f"{url}/usage", headers=headers)
    assert usage.status_code == 200, usage.text
    assert usage.json() == {"in_use_by": 1}

    rejected = http_client.put(url, json={"is_active": False}, headers=headers)
    assert rejected.status_code == 409, rejected.text
    assert rejected.json()["detail"]["in_use_by"] == 1
    db.refresh(product)
    assert product.is_active is True

    updated = http_client.put(
        url, json={"is_active": False, "confirm_deactivation": True}, headers=headers
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["is_active"] is False
    db.refresh(project)
    assert project.product_id == product.id

    audit = db.query(AuditLog).filter_by(
        action="products.updated",
        entity_type="products",
        entity_id=str(product.id),
        organization_id=product.organization_id,
        user_id=seed_data["admin"].id,
    ).one()
    assert json.loads(audit.metadata_json) == {
        "name": product.name,
        "is_active": False,
        "registros_afectados": 1,
    }


def test_producto_inactivo_sigue_en_gestion_y_puede_reactivarse(
    http_client, admin_token, product
):
    headers = _auth(admin_token)
    url = f"{API}/{product.id}"

    disabled = http_client.put(url, json={"is_active": False}, headers=headers)
    assert disabled.status_code == 200, disabled.text
    assert disabled.json()["is_active"] is False

    active = http_client.get(API, headers=headers)
    assert active.status_code == 200, active.text
    assert product.id not in {item["id"] for item in active.json()}

    management = http_client.get(f"{API}/manage", headers=headers)
    assert management.status_code == 200, management.text
    assert {item["id"]: item["is_active"] for item in management.json()}[product.id] is False

    enabled = http_client.put(url, json={"is_active": True}, headers=headers)
    assert enabled.status_code == 200, enabled.text
    assert enabled.json()["is_active"] is True
    active = http_client.get(API, headers=headers)
    assert active.status_code == 200, active.text
    assert product.id in {item["id"] for item in active.json()}


def test_organizacion_ajena_no_puede_gestionar_ni_consultar_uso(
    db, http_client, admin_token
):
    headers = _auth(admin_token)
    other_org = Organization(name="Organización ajena a productos", slug="ajena-productos")
    db.add(other_org)
    db.flush()
    foreign_product = Product(
        organization_id=other_org.id, name="Producto ajeno", slug="producto-ajeno"
    )
    db.add(foreign_product)
    db.commit()
    url = f"{API}/{foreign_product.id}"

    management = http_client.get(f"{API}/manage", headers=headers)
    assert management.status_code == 200, management.text
    assert foreign_product.id not in {item["id"] for item in management.json()}
    assert http_client.get(f"{url}/usage", headers=headers).status_code == 404
    assert http_client.put(url, json={"is_active": False}, headers=headers).status_code == 404
    db.refresh(foreign_product)
    assert foreign_product.is_active is True


def test_colaborador_no_puede_gestionar_productos(http_client, collaborator_token, product):
    headers = _auth(collaborator_token)
    url = f"{API}/{product.id}"

    assert http_client.get(API, headers=headers).status_code == 200
    assert http_client.get(f"{API}/manage", headers=headers).status_code == 403
    assert http_client.get(f"{url}/usage", headers=headers).status_code == 403
    assert http_client.put(url, json={"is_active": False}, headers=headers).status_code == 403

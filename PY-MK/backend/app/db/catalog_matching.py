"""Cruces exactos de marca y modelo con la misma comparación del motor de datos."""

from sqlalchemy import and_, func, select

from app.db.models.catalog_device import CatalogDevice


def catalog_key(column):
    return func.lower(func.trim(column))


def matching_identity(vendor, model, catalog_brand, catalog_model):
    return and_(catalog_key(vendor) == catalog_brand, catalog_key(model) == catalog_model)


def grouped_catalog():
    brand = catalog_key(CatalogDevice.brand)
    model = catalog_key(CatalogDevice.model)
    return (
        select(brand.label("brand"), model.label("model"), func.count().label("matches"),
               func.min(CatalogDevice.id).label("ref"), func.min(CatalogDevice.eol_date).label("eol"))
        .where(brand != "", model != "")
        .group_by(brand, model)
        .subquery()
    )


def unique_catalog_device(connection, vendor, model):
    if not vendor or not model or not vendor.strip() or not model.strip():
        return None
    ids = connection.scalars(
        select(CatalogDevice.id)
        .where(matching_identity(vendor, model, catalog_key(CatalogDevice.brand), catalog_key(CatalogDevice.model)))
        .order_by(CatalogDevice.id)
        .limit(2)
    ).all()
    return ids[0] if len(ids) == 1 else None

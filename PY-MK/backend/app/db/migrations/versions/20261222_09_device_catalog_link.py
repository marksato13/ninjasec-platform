"""Vincula el parque al modelo de catálogo cuando marca y modelo son inequívocos."""

from alembic import op
import sqlalchemy as sa

revision = "20261222_09"
down_revision = "20261222_08"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("devices") as batch:
        batch.add_column(sa.Column("catalog_device_id", sa.Integer(), nullable=True))
        batch.create_foreign_key(
            op.f("fk_devices_catalog_device_id_catalog_devices"), "catalog_devices",
            ["catalog_device_id"], ["id"], ondelete="RESTRICT",
        )
        batch.create_index("ix_devices_catalog_device_id", ["catalog_device_id"])
    op.execute(sa.text("""
        WITH matched_catalog AS (
            SELECT lower(trim(brand)) AS brand_key, lower(trim(model)) AS model_key,
                   min(id) AS catalog_id
            FROM catalog_devices
            WHERE trim(brand) <> '' AND trim(model) <> ''
            GROUP BY lower(trim(brand)), lower(trim(model))
            HAVING count(*) = 1
        )
        UPDATE devices
        SET catalog_device_id = matched_catalog.catalog_id
        FROM matched_catalog
        WHERE devices.catalog_device_id IS NULL
          AND lower(trim(devices.vendor)) = matched_catalog.brand_key
          AND lower(trim(devices.model)) = matched_catalog.model_key
    """))


def downgrade() -> None:
    with op.batch_alter_table("devices") as batch:
        batch.drop_index("ix_devices_catalog_device_id")
        batch.drop_constraint(op.f("fk_devices_catalog_device_id_catalog_devices"), type_="foreignkey")
        batch.drop_column("catalog_device_id")

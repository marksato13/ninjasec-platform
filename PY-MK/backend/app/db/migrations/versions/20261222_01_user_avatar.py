"""Avatar de la persona

Revision ID: 20261222_01
Revises: 20261221_15
Create Date: 2026-12-15

Una sola columna cubre los tres casos, porque son el mismo dato —de dónde sale
la imagen— y partirlo en dos obliga a mantenerlos coherentes a mano:

- NULL          -> se dibuja a partir del nombre, sin guardar nada
- "gen:<sello>" -> dibujado, con la variante que la persona eligió
- cualquier otro-> la clave del archivo que subió

Nullable y sin valor por defecto: nadie tiene avatar hasta que lo pone, y un
usuario sin imagen no es un usuario incompleto.
"""

import sqlalchemy as sa
from alembic import op

revision = "20261222_01"
down_revision = "20261221_15"
branch_labels = None
depends_on = None


def _tiene_columna(tabla: str, columna: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return any(c["name"] == columna for c in inspector.get_columns(tabla))


def upgrade() -> None:
    if not _tiene_columna("users", "avatar_url"):
        op.add_column("users", sa.Column("avatar_url", sa.String(255), nullable=True))


def downgrade() -> None:
    if _tiene_columna("users", "avatar_url"):
        op.drop_column("users", "avatar_url")

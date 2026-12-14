"""Historial inmutable del contenido y vigencia de los documentos de proyecto."""
from alembic import op
import sqlalchemy as sa

revision = "20261221_10"
down_revision = "20261221_09"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("project_docs", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("project_docs", sa.Column("expires_on", sa.Date()))
    op.create_table(
        "project_doc_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("document_id", sa.Integer(), sa.ForeignKey("project_docs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("summary", sa.String(400)),
        sa.Column("preview_md", sa.String(4000)),
        sa.Column("github_url", sa.String(255)),
        sa.Column("file_url", sa.String(500)),
        sa.Column("file_key", sa.String(500)),
        sa.Column("file_name", sa.String(255)),
        sa.Column("file_type", sa.String(120)),
        sa.Column("file_size", sa.Integer()),
        sa.Column("expires_on", sa.Date()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("organization_id", "document_id", "version", name="uq_document_history"),
    )


def downgrade():
    op.drop_table("project_doc_versions")
    op.drop_column("project_docs", "expires_on")
    op.drop_column("project_docs", "version")

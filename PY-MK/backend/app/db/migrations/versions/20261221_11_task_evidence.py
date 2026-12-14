"""Referencia opcional de una tarea y pertenencia explícita de incidencias a proyectos."""
import sqlalchemy as sa
from alembic import op

revision = "20261221_11"
down_revision = "20261221_10"
branch_labels = None
depends_on = None


_LINKS = (
    ("support_tickets", "evidence_project_id", "projects"),
    ("project_tasks", "ticket_id", "support_tickets"),
    ("project_tasks", "finding_id", "review_findings"),
)


def upgrade():
    for table, column, target in _LINKS:
        op.add_column(table, sa.Column(column, sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{table}_{column}_{target}", table, target, [column], ["id"], ondelete="SET NULL")
        op.create_index(f"ix_{table}_{column}", table, [column])
    op.create_check_constraint("task_single_evidence", "project_tasks", "ticket_id IS NULL OR finding_id IS NULL")


def downgrade():
    op.drop_constraint("task_single_evidence", "project_tasks", type_="check")
    for table, column, target in reversed(_LINKS):
        op.drop_index(f"ix_{table}_{column}", table_name=table)
        op.drop_constraint(f"fk_{table}_{column}_{target}", table, type_="foreignkey")
        op.drop_column(table, column)

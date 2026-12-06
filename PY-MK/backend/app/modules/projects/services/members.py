from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.filtro_lineas import limite
from app.db.models.enums import RoleCode
from app.db.models.project import Project
from app.db.models.user import User


def lock_project(db: Session, project_id: int, organization_id: int) -> Project | None:
    """Serializa cambios de miembros dentro de la transacción actual."""
    return db.scalar(
        select(Project)
        .where(Project.id == project_id, Project.organization_id == organization_id)
        .with_for_update(of=Project)
        .execution_options(populate_existing=True)
    )


def visible_internal_users(db: Session, organization_id: int, user_ids: list[int] | None = None):
    stmt = select(User).where(
        User.organization_id == organization_id,
        User.role_code != RoleCode.CLIENT,
    )
    if user_ids is not None:
        stmt = stmt.where(User.id.in_(user_ids))
    if (restriction := limite(db)) is not None:
        stmt = stmt.where(User.id.in_(restriction.personas()))
    return stmt

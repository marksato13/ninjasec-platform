"""Privacidad adicional a la de línea. Solo un resumen editorial sale del equipo."""

from functools import cache

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import with_loader_criteria

from app.db.base import Base


def private_projects(user_id: int, organization_id: int):
    """Subconsulta Core independiente del filtro ORM. Nunca cargar el modelo para una vista resumida."""
    projects = Base.metadata.tables["projects"].c
    members = Base.metadata.tables["project_members"].c
    assigned = select(members.project_id).where(members.user_id == user_id).correlate(None)
    return select(projects.id).where(
        projects.organization_id == organization_id,
        projects.admin_summary.is_not(None),
        projects.id.not_in(assigned),
    ).correlate(None)


@cache
def _project_relations(mapped_count: int):
    """Cachea solo la estructura. Los permisos y las subconsultas son propios de cada petición."""
    result = []
    for mapper in Base.registry.mappers:
        fields = tuple(
            (column.key, column.nullable) for column in mapper.local_table.columns
            if any(fk.target_fullname == "projects.id" for fk in column.foreign_keys)
        )
        result.append((mapper.class_, mapper.local_table.name, fields))
    return tuple(sorted(result, key=lambda item: item[1]))


def project_scope(user_id: int, organization_id: int, parents):
    """Oculta también los recursos consultados directamente, sin abrir la ficha de proyecto."""
    tables = Base.metadata.tables
    hidden = private_projects(user_id, organization_id)
    descendants = {"projects": hidden}
    options = []
    # Reutiliza el árbol de relaciones del filtro por línea, incluidos los hijos de segundo nivel.
    def blocked_ids(name):
        if name in descendants:
            return descendants[name]
        if name not in parents:
            return None
        column, parent = parents[name]
        blocked = blocked_ids(parent)
        if blocked is None:
            return None
        table = tables[name].c
        descendants[name] = select(table.id).where(table[column].in_(blocked)).correlate(None)
        return descendants[name]

    for model, name, fields in _project_relations(len(Base.registry.mappers)):
        predicates = []
        if name == "projects":
            predicates.append(model.id.not_in(hidden))
        for field_name, nullable in fields:
            field = getattr(model, field_name)
            predicates.append(or_(field.is_(None), field.not_in(hidden)) if nullable else field.not_in(hidden))
        if name in parents and parents[name][1] != "projects":
            column, parent = parents[name]
            denied = blocked_ids(parent)
            if denied is not None:
                predicates.append(getattr(model, column).not_in(denied))
        if predicates:
            options.append(with_loader_criteria(model, and_(*predicates), include_aliases=True))
    return options

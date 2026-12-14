"""Reglas de versión comunes a cambios, adjuntos y recuperación del contenido."""
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.time_utils import utcnow
from app.db.models.enums import RoleCode
from app.db.models.project_doc import ProjectDoc, ProjectDocVersion
from app.modules.docs.schemas.project_doc import ProjectDocRead


CONTENT = ("title", "summary", "preview_md", "github_url", "expires_on", "file_name",
           "file_url", "file_key", "file_size", "file_type")


def expired(doc: ProjectDoc) -> bool:
    # Lima, UTC-5. El documento vence al concluir el día indicado.
    return doc.expires_on is not None and doc.expires_on < (utcnow() - timedelta(hours=5)).date()


def present(doc: ProjectDoc, user) -> ProjectDocRead:
    result = ProjectDocRead.model_validate(doc)
    result.expired = expired(doc)
    result.can_restore = user.role in (RoleCode.ADMIN.value, RoleCode.SUPER_ADMIN.value)
    return result


def check_version(doc: ProjectDoc, expected: int | None):
    if expected is not None and expected != doc.version:
        raise HTTPException(409, "El documento cambió. Recarga y revisa la versión actual.")


def advance(db: Session, doc: ProjectDoc, organization_id: int):
    db.add(ProjectDocVersion(organization_id=organization_id, document_id=doc.id,
                             version=doc.version, **{key: getattr(doc, key) for key in CONTENT}))
    doc.version += 1
    doc.client_decision = None
    doc.client_decision_note = None
    doc.client_decision_by = None
    doc.client_decision_at = None
    doc.verified_by = None
    doc.verified_at = None

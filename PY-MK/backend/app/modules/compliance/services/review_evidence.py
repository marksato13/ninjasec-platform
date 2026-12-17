"""Agrega hallazgos abiertos sin exponer el contenido de las revisiones."""

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app.common.accesos import de_persona
from app.common.alcance import ve_cliente
from app.common.filtro_lineas import limite
from app.db.models.enums import FindingSeverity, FindingStatus, RoleCode
from app.db.models.security_review import ReviewFinding, SecurityReview


class FindingDistribution(BaseModel):
    critical: int
    high: int
    medium: int
    low: int
    info: int


class ReviewEvidence(BaseModel):
    client_id: int
    review_count: int
    total: int
    distribution: FindingDistribution


def get_review_evidence(db: Session, user, client_id: int) -> ReviewEvidence:
    if user.role != RoleCode.SUPER_ADMIN.value:
        access = de_persona(db, user).modulos
        if any(access[code].level not in {"read", "write"} for code in ("sgsi", "reviews")):
            raise HTTPException(403, "La evidencia requiere acceso de lectura a Gestión SGSI y Revisiones.")
    if not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente no encontrado.")

    counts = [
        func.count(case((ReviewFinding.severity == severity, 1))).label(severity.value)
        for severity in FindingSeverity
    ]
    query = (
        select(func.count(func.distinct(SecurityReview.id)).label("review_count"), *counts)
        .select_from(SecurityReview)
        .outerjoin(ReviewFinding, and_(
            ReviewFinding.review_id == SecurityReview.id,
            ReviewFinding.status == FindingStatus.OPEN,
        ))
        .where(
            SecurityReview.organization_id == user.organization_id,
            SecurityReview.client_id == client_id,
        )
    )
    if user.role == RoleCode.COLLABORATOR.value:
        query = query.where(SecurityReview.reviewer_user_id == user.id)
    if (scope := limite(db)) is not None:
        query = query.where(scope.condicion("security_reviews", SecurityReview))
    row = db.execute(query).mappings().one()
    distribution = {severity.value: row[severity.value] for severity in FindingSeverity}
    return ReviewEvidence(
        client_id=client_id, review_count=row["review_count"], total=sum(distribution.values()),
        distribution=FindingDistribution(**distribution),
    )

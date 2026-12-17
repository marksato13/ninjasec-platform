"""24-P2. Evidencia agregada de hallazgos abiertos de Revisiones para A.8.8."""

import pytest

from app.db.models.business_line import BusinessLine, ClientLine, UserLine
from app.db.models.compliance import ClientControlStatus, ComplianceControl, ComplianceFramework
from app.db.models.enums import FindingSeverity, FindingStatus, ReviewStatus, RoleCode
from app.db.models.project_member import ProjectMember
from app.db.models.security_review import ReviewFinding, SecurityReview
from app.db.seed import seed_compliance_catalog
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_compliance_soa import _client
from tests.test_critical_device_alerts import _integration
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario

URL = f"{API}/compliance/evidence/findings"
ZERO = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}


@pytest.fixture
def case(db, seed_data):
    return _escenario(db)


def _review(db, case, *, client=None, reviewer=AD, status=ReviewStatus.IN_PROGRESS):
    integration = _integration(db, case.org)
    integration.client_id = client if client is not None else case.c
    review = SecurityReview(
        organization_id=case.org, client_id=integration.client_id, integration_id=integration.id,
        status=status, reviewer_user_id=case.u[reviewer] if reviewer else None, notes="Nota interna de prueba",
    )
    db.add(review)
    db.flush()
    return review.id


def _finding(db, review, severity, status=FindingStatus.OPEN):
    finding = ReviewFinding(
        review_id=review, severity=severity, status=status, title="Título privado",
        description="Descripción de prueba", evidence_url="https://prueba.invalid/evidencia",
    )
    db.add(finding)
    return finding


def _get(http_client, headers, client_id, status=200):
    response = http_client.get(URL, headers=headers, params={"client_id": client_id})
    assert response.status_code == status, response.text
    return response.json()


def test_counts_open_findings_by_severity_without_exposing_details_or_duplicating_reviews(db, http_client, case):
    active = _review(db, case)
    closed = _review(db, case, status=ReviewStatus.CLOSED)
    _review(db, case, status=ReviewStatus.SCHEDULED, reviewer=None)
    for severity in FindingSeverity:
        _finding(db, active, severity)
    # Cerrar la revisión no resuelve sus hallazgos.
    _finding(db, closed, FindingSeverity.HIGH)
    for status in (FindingStatus.IN_PROGRESS, FindingStatus.ACCEPTED, FindingStatus.RESOLVED):
        _finding(db, active, FindingSeverity.CRITICAL, status)
    db.commit()

    assert _get(http_client, case.h[AD], case.c) == {
        "client_id": case.c, "review_count": 3, "total": 6,
        "distribution": {"critical": 1, "high": 2, "medium": 1, "low": 1, "info": 1},
    }


def test_totals_count_all_open_findings_beyond_one_hundred(db, http_client, case):
    review = _review(db, case)
    for _ in range(101):
        _finding(db, review, FindingSeverity.LOW)
    db.commit()
    assert _get(http_client, case.h[SA], case.c) == {
        "client_id": case.c, "review_count": 1, "total": 101, "distribution": ZERO | {"low": 101},
    }


def test_no_reviews_is_distinct_from_reviews_with_no_open_findings(db, http_client, case):
    empty = {"client_id": case.c, "review_count": 0, "total": 0, "distribution": ZERO}
    assert _get(http_client, case.h[AD], case.c) == empty
    _finding(db, _review(db, case), FindingSeverity.HIGH, FindingStatus.ACCEPTED)
    db.commit()
    assert _get(http_client, case.h[AD], case.c) == empty | {"review_count": 1}


def test_evidence_recalculates_after_review_updates_without_mutating_soa(db, http_client, case):
    seed_compliance_catalog(db)
    framework = db.query(ComplianceFramework).filter_by(slug="iso-27001-2022").one()
    control = db.query(ComplianceControl).filter_by(framework_id=framework.id, code="A.8.8").one()
    status = ClientControlStatus(
        client_id=case.c, control_id=control.id, implementation_status="implemented", maturity_level=4,
    )
    db.add(status)
    finding = _finding(db, _review(db, case), FindingSeverity.CRITICAL)
    db.commit()
    previous = status.id, status.updated_at
    headers = case.h[AD]
    path = f"{API}/security-reviews/findings/{finding.id}"
    assert _get(http_client, headers, case.c)["distribution"] == ZERO | {"critical": 1}
    update = http_client.patch(path, headers=headers, json={"severity": "medium"})
    assert update.status_code == 200, update.text
    assert _get(http_client, headers, case.c)["distribution"] == ZERO | {"medium": 1}
    update = http_client.patch(path, headers=headers, json={"status": "resolved"})
    assert update.status_code == 200, update.text
    assert _get(http_client, headers, case.c) == {
        "client_id": case.c, "review_count": 1, "total": 0, "distribution": ZERO,
    }
    db.expire_all()
    [current] = db.query(ClientControlStatus).filter_by(client_id=case.c).all()
    assert (current.id, current.updated_at) == previous
    assert (current.implementation_status, current.maturity_level) == ("implemented", 4)
    assert finding.status == FindingStatus.RESOLVED


def test_missing_client_and_scope_boundaries(db, http_client, case):
    other = _client(db, case.org, "Segundo")
    outside = _escenario(db)
    _finding(db, _review(db, case, client=other.id), FindingSeverity.CRITICAL)
    _finding(db, _review(db, outside), FindingSeverity.HIGH)
    db.commit()

    assert http_client.get(URL, headers=case.h[AD]).status_code == 422
    for role in (AD, SA):
        _get(http_client, case.h[role], outside.c, status=404)
        assert _get(http_client, case.h[role], case.c) == {
            "client_id": case.c, "review_count": 0, "total": 0, "distribution": ZERO,
        }
        assert _get(http_client, case.h[role], other.id)["distribution"] == ZERO | {"critical": 1}


def test_collaborator_can_only_count_assigned_reviews_even_with_project_access(db, http_client, case):
    _finding(db, _review(db, case), FindingSeverity.CRITICAL)
    _finding(db, _review(db, case, reviewer=None), FindingSeverity.HIGH)
    db.commit()
    _get(http_client, case.h[CO], case.c, status=404)

    db.add(ProjectMember(project_id=case.p, user_id=case.u[CO]))
    db.commit()
    assert _get(http_client, case.h[CO], case.c) == {
        "client_id": case.c, "review_count": 0, "total": 0, "distribution": ZERO,
    }
    _finding(db, _review(db, case, reviewer=CO), FindingSeverity.LOW)
    db.commit()
    assert _get(http_client, case.h[CO], case.c) == {
        "client_id": case.c, "review_count": 1, "total": 1, "distribution": ZERO | {"low": 1},
    }
    assert _get(http_client, case.h[AD], case.c)["review_count"] == 3


def test_limited_admin_cannot_read_another_business_lines_client(db, http_client, case):
    other = _client(db, case.org, "Otra línea")
    security = BusinessLine(organization_id=case.org, code="sec", name="Seguridad", family="sec")
    development = BusinessLine(organization_id=case.org, code="dev", name="Desarrollo", family="dev")
    db.add_all([security, development])
    db.flush()
    db.add_all([
        UserLine(user_id=case.u[AD], line_id=security.id),
        ClientLine(client_id=case.c, line_id=security.id),
        ClientLine(client_id=other.id, line_id=development.id),
    ])
    _finding(db, _review(db, case), FindingSeverity.HIGH)
    _finding(db, _review(db, case, client=other.id), FindingSeverity.CRITICAL)
    db.commit()
    assert _get(http_client, case.h[AD], case.c)["total"] == 1
    _get(http_client, case.h[AD], other.id, status=404)


@pytest.mark.parametrize("role", [CL, RoleCode.PARTNER])
def test_portal_roles_cannot_read_findings_evidence(http_client, case, role):
    _get(http_client, case.h[role], case.c, status=403)


@pytest.mark.parametrize("module", ["sgsi", "reviews"])
def test_both_modules_require_read_access(http_client, case, module):
    levels = {"sgsi": "read", "reviews": "read"}
    assert _niveles(http_client, case, AD, modules=levels).status_code == 200
    _get(http_client, case.h[AD], case.c)
    assert _niveles(http_client, case, AD, modules={module: "none"}).status_code == 200
    _get(http_client, case.h[AD], case.c, status=403)

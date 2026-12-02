"""15-P-03: el listado consolida puntajes dentro de la organización."""

from uuid import uuid4

import pytest

from app.db.models.application_review import ApplicationReview
from app.db.models.enums import ApplicationRecommendation, RoleCode
from app.db.models.job_application import JobApplication
from app.db.models.organization import Organization
from tests.conftest import API
from tests.work_orders_util import usuario

URL = f"{API}/job-applications/"


@pytest.fixture
def h(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


def _application(db, organization_id):
    application = JobApplication(
        organization_id=organization_id,
        full_name="Persona postulante",
        email=f"{uuid4().hex}@example.com",
    )
    db.add(application)
    db.flush()
    return application


def _add_reviews(db, application, reviewer, scores):
    db.add_all(
        [
            ApplicationReview(
                application_id=application.id,
                reviewer_user_id=reviewer.id,
                score=score,
                recommendation=ApplicationRecommendation.HOLD,
            )
            for score in scores
        ]
    )


def test_list_reports_count_and_average_for_each_application(db, http_client, seed_data, h):
    expected = {}
    for scores, average in (([], None), ([4], 4.0), ([4, 4, 5], 4.3)):
        application = _application(db, seed_data["org"].id)
        _add_reviews(db, application, seed_data["admin"], scores)
        expected[application.id] = (len(scores), average)
    db.commit()

    response = http_client.get(URL, headers=h)

    assert response.status_code == 200, response.text
    results = {
        row["id"]: (row["review_count"], row["average_score"])
        for row in response.json()
        if row["id"] in expected
    }
    assert results == expected
    assert all(type(count) is int for count, _ in results.values())


def test_list_excludes_reviews_from_another_organization(db, http_client, seed_data, h):
    suffix = uuid4().hex[:8]
    other_org = Organization(name=f"Otra {suffix}", slug=f"otra-{suffix}")
    db.add(other_org)
    db.flush()
    other_reviewer, _ = usuario(
        db, http_client, other_org.id, RoleCode.COLLABORATOR, activo=False
    )
    local_application = _application(db, seed_data["org"].id)
    other_application = _application(db, other_org.id)
    _add_reviews(db, local_application, seed_data["admin"], [5])
    # Una evaluación histórica puede tener un revisor de otra organización.
    _add_reviews(db, local_application, other_reviewer, [1])
    _add_reviews(db, other_application, other_reviewer, [2, 3])
    db.commit()

    response = http_client.get(URL, headers=h)

    assert response.status_code == 200, response.text
    results = {row["id"]: row for row in response.json()}
    assert other_application.id not in results
    assert results[local_application.id]["review_count"] == 1
    assert results[local_application.id]["average_score"] == 5.0

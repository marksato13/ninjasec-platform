"""17-P-03. La selección puede cambiar mientras otra persona revisa la bandeja."""
import pytest

from app.db.models.audit_log import AuditLog
from tests.test_approval_pending_count_and_rejection_reason import (
    API, _auth, _pending_items, _super_admin,
)


def _routes(items):
    skill, cert = items
    return (
        f"{API}/skills/user-skills/{skill.id}/verify",
        f"{API}/user-certifications/{cert.id}/verify",
    )


@pytest.mark.parametrize("index", [0, 1], ids=["skill", "certificacion"])
def test_lote_conserva_decisiones_y_no_duplica_auditoria(db, http_client, seed_data, index):
    reviewer, session = _super_admin(db, seed_data)
    items = _pending_items(db, seed_data["collab"].id, f"lote-{index}")
    url = _routes(items)[index]
    payload = {"status": "approved", "only_if_pending": True}
    for status in (200, 409):
        result = http_client.post(url, headers=_auth(session), json=payload)
        assert result.status_code == status, result.text
    assert db.query(AuditLog).filter_by(
        user_id=reviewer.id, entity_id=str(items[index].id),
        action=("user_skill.approved", "user_certification.approved")[index],
    ).count() == 1
    rejected = _pending_items(db, seed_data["collab"].id, f"resuelto-{index}")
    url = _routes(rejected)[index]
    decision = {"status": "rejected", "rejection_reason": "Falta la evidencia"}
    assert http_client.post(url, headers=_auth(session), json=decision).status_code == 200
    assert http_client.post(url, headers=_auth(session), json=payload).status_code == 409
    db.refresh(rejected[index])
    assert rejected[index].rejection_reason == "Falta la evidencia"
    assert rejected[index].status.value == "rejected"


def test_lote_impide_autovalidacion_y_no_eleva_permisos(db, http_client, seed_data, collaborator_token):
    reviewer, session = _super_admin(db, seed_data)
    items = _pending_items(db, reviewer.id, "lote-propio")
    for url in _routes(items):
        for identity in (session, collaborator_token):
            response = http_client.post(
                url, headers=_auth(identity), json={"status": "approved", "only_if_pending": True}
            )
            assert response.status_code == 403
    for item in items:
        db.refresh(item)
        assert item.status.value == "pending"

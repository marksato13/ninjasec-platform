"""36-P-08. Revisión de monto y avisos derivados, con organizaciones sintéticas."""

from importlib import import_module

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect

from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode
from tests.conftest import API
from tests.test_modulos_por_persona import AD, _escenario
from tests.work_orders_util import AuditLog, Caso, Quote, WorkEvent, WorkRequest, hoy, timedelta, usuario

pytestmark = pytest.mark.usefixtures("seed_data")
POLICY = "/quotes/review-policy"


@pytest.fixture
def case(db, http_client):
    c = Caso(db, http_client)
    _, c.manager = usuario(db, http_client, c.org, RoleCode.SUPER_ADMIN)
    return c


def configure(c, pen=None, usd=None, who=None):
    return c.h.put(f"{API}{POLICY}", json={"PEN": pen, "USD": usd}, headers=who or c.manager)


def edit(c, qid, revision, who=None, **changes):
    return c.h.put(f"{API}/quotes/{qid}?revision={revision}", json=c.cotizacion(**changes), headers=who or c.admin)


def review(c, qid, revision, decision, who, note=None):
    return c.post(f"/quotes/{qid}/review", who, {"decision": decision, "revision": revision, "note": note})


def levels(c, user, **changes):
    result = c.h.put(f"{API}/module-access/{user.id}/levels", json=changes, headers=c.manager)
    assert result.status_code == 200, result.status_code


def test_policy_limits_and_currency(case):
    c = case
    assert c.get(POLICY, c.admin).json() == {"PEN": None, "USD": None}
    for user in (c.cli, c.tec):
        assert c.get(POLICY, user).status_code == 403
    assert configure(c, "20", who=c.admin).status_code == 403
    for bad in ("0", "-1", "20.012", "10000000000"):
        assert configure(c, bad).status_code == 422
    assert configure(c, "242.14", "242.13").json() == {"PEN": "242.14", "USD": "242.13"}
    _, qid = c.borrador()
    draft = c.get(f"/quotes/{qid}", c.admin).json()
    assert draft["total"] == "242.14"
    assert draft["review"]["status"] == "not_required"
    assert review(c, qid, 1, "request", c.admin).status_code == 409
    usd = edit(c, qid, 1, currency="USD").json()
    assert usd["review"]["status"] == "required"
    assert edit(c, qid, 2, currency="USD", with_igv=False).json()["review"]["status"] == "not_required"


def test_workflow_is_internal_until_sent(case, db):
    c = case
    configure(c, "215")
    _, qid = c.borrador()
    path = f"/quotes/{qid}"
    assert c.post(path + "/send", c.admin).status_code == 409
    assert c.post(path + "/send?revision=1", c.admin).status_code == 409
    assert review(c, qid, 1, "request", c.admin).json()["review_pending"] is True
    assert c.get("/quotes", c.admin).json()[0]["review_pending"] is True
    assert c.get(path, c.manager).json()["review"]["can_review"] is True
    assert c.get(path, c.cli).status_code == 404
    assert c.get("/quotes", c.cli).json() == []
    assert edit(c, qid, 2).status_code == 409
    assert review(c, qid, 2, "return", c.manager, "   ").status_code == 422
    assert review(c, qid, 2, "return", c.manager, "Revisar plazo").json()["review"]["status"] == "changes_requested"
    assert edit(c, qid, 3).status_code == 409
    assert review(c, qid, 3, "request", c.admin).status_code == 409
    assert edit(c, qid, 3, valid_until=(hoy() + timedelta(days=5)).isoformat()).status_code == 200
    assert review(c, qid, 4, "request", c.admin).status_code == 200
    assert review(c, qid, 2, "approve", c.manager).status_code == 409
    assert review(c, qid, 5, "approve", c.manager, "Visto interno").status_code == 200
    assert c.get("/work-orders", c.manager).json() == []
    assert c.post(path + "/send?revision=5", c.admin).status_code == 409
    assert c.post(path + "/send?revision=6", c.admin).status_code == 200
    visible = c.get(path, c.cli)
    assert visible.json()["review"] is None and not visible.json()["review_pending"]
    assert "Visto interno" not in visible.text and "Revisar plazo" not in visible.text
    assert len(visible.json()["events"]) == 1
    assert c.post(path + "/decision", c.cli, {"decision": "approved"}).json()["work_order_id"]
    logs = db.query(AuditLog).filter_by(organization_id=c.org, action="quote.review_approved").all()
    assert len(logs) == 1 and "Visto interno" not in logs[0].metadata_json
    assert db.query(WorkEvent).filter_by(quote_id=qid, internal=True).count() == 4


def test_separation_of_duties_and_organization(case, db, http_client):
    c = case
    configure(c, "100")
    _, qid = c.borrador()
    editor, editor_h = usuario(db, http_client, c.org, RoleCode.ADMIN)
    reviewer, reviewer_h = usuario(db, http_client, c.org, RoleCode.ADMIN)
    other = _escenario(db).h[AD]
    levels(c, c.admin_u, capabilities={"quotes.review": True})
    levels(c, editor, capabilities={"quotes.review": True})
    assert edit(c, qid, 1, who=editor_h, with_igv=False).status_code == 200
    assert review(c, qid, 2, "request", c.admin).status_code == 200
    for who in (c.admin, editor_h, reviewer_h, c.tec, c.cli):
        assert review(c, qid, 3, "approve", who).status_code == 403
    assert c.get(POLICY, other).json()["PEN"] is None
    assert review(c, qid, 3, "approve", other).status_code == 404
    levels(c, reviewer, capabilities={"quotes.review": True})
    levels(c, reviewer, modules={"quotes": "read"})
    assert not c.get(f"/quotes/{qid}", reviewer_h).json()["review"]["can_review"]
    assert review(c, qid, 3, "approve", reviewer_h).status_code == 403
    levels(c, reviewer, modules={"quotes": "write"})
    assert review(c, qid, 3, "approve", reviewer_h).status_code == 200


def test_new_terms_and_policy_invalidate_only_affected_drafts(case):
    c = case
    configure(c, "200")
    _, qid = c.borrador()
    assert review(c, qid, 1, "request", c.admin).status_code == 200
    assert review(c, qid, 2, "approve", c.manager).status_code == 200
    assert edit(c, qid, 3, with_igv=False).json()["review"]["status"] == "required"
    assert review(c, qid, 4, "request", c.admin).status_code == 200
    assert review(c, qid, 5, "approve", c.manager).status_code == 200
    configure(c, "200", "50")
    assert c.get(f"/quotes/{qid}", c.admin).json()["review"]["revision"] == 6
    configure(c, "199", "50")
    configure(c, "200", "50")
    assert c.get(f"/quotes/{qid}", c.admin).json()["review"]["status"] == "required"
    assert c.post(f"/quotes/{qid}/send?revision=8", c.admin).status_code == 409


def test_expired_pending_draft_can_be_returned(case, db):
    c = case
    configure(c, "10")
    _, qid = c.borrador()
    assert review(c, qid, 1, "request", c.admin).status_code == 200
    db.get(Quote, qid).valid_until = hoy() - timedelta(days=1)
    db.commit()
    assert review(c, qid, 2, "approve", c.manager).status_code == 409
    assert review(c, qid, 2, "return", c.manager, "Actualizar vigencia").status_code == 200


def alerts(c, who, suffix=""):
    response = c.get("/alerts/active" + suffix, who)
    assert response.status_code == 200, response.status_code
    return [(a["type"], a["entity_id"]) for a in response.json() if a["entity_type"] in ("quote", "work_order")]


def test_alert_window_assignment_and_access(case, db):
    c = case
    ids = []
    for days in (-1, 0, 7, 8):
        _, qid = c.enviada()
        db.get(Quote, qid).valid_until = hoy() + timedelta(days=days)
        ids.append(qid)
        db.commit()
    oid = c.orden()
    due = [("quote_expiring", ids[1]), ("quote_expiring", ids[2])]
    unassigned = [("order_unassigned", oid)]
    assert alerts(c, c.admin) == due + unassigned
    assert alerts(c, c.admin, f"?client_id={c.otro.id}") == []
    assert alerts(c, c.tec) == []
    assert alerts(c, _escenario(db).h[AD]) == []
    levels(c, c.admin_u, modules={"quotes": "none"})
    assert alerts(c, c.admin) == unassigned
    levels(c, c.admin_u, modules={"quotes": "read", "work-orders": "none"})
    assert alerts(c, c.admin) == due
    assert not any(q["work_order_id"] for q in c.get("/quotes", c.admin).json())
    assert any(q["work_order_id"] == oid for q in c.get("/quotes", c.manager).json())
    assert c.post(f"/work-orders/{oid}/assign", c.manager, {"assigned_to": c.tec_u.id}).status_code == 200
    assert c.post(f"/quotes/{ids[2]}/versions", c.manager).status_code == 201
    assert alerts(c, c.manager) == due[:1]


def test_alerts_follow_the_request_line(case, db):
    c = case
    rid, qid = c.enviada()
    db.get(Quote, qid).valid_until = hoy()
    lines = [BusinessLine(organization_id=c.org, code=code, name=code, family=code) for code in ("dev", "sec")]
    db.add_all(lines)
    db.flush()
    db.add(UserLine(user_id=c.admin_u.id, line_id=lines[0].id))
    db.get(WorkRequest, rid).line_id = lines[1].id
    db.commit()
    assert alerts(c, c.admin) == []
    assert alerts(c, c.manager) == [("quote_expiring", qid)]


def test_migration_keeps_existing_data():
    migration = import_module("app.db.migrations.versions.20261221_13_quote_review")
    with create_engine("sqlite://").begin() as conn, Operations.context(MigrationContext.configure(conn)):
        conn.exec_driver_sql("CREATE TABLE organization_alert_thresholds (organization_id INTEGER PRIMARY KEY)")
        conn.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
        conn.exec_driver_sql("CREATE TABLE quotes (id INTEGER PRIMARY KEY, status VARCHAR(20))")
        conn.exec_driver_sql("INSERT INTO quotes VALUES (1, 'sent')")
        conn.exec_driver_sql("INSERT INTO organization_alert_thresholds VALUES (3)")
        migration.upgrade()
        assert conn.exec_driver_sql("SELECT status, review_state, review_revision FROM quotes").one() == ("sent", "idle", 1)
        assert conn.exec_driver_sql("SELECT quote_limit_pen, quote_limit_usd FROM organization_alert_thresholds").one() == (None, None)
        migration.downgrade()
        assert [col["name"] for col in inspect(conn).get_columns("quotes")] == ["id", "status"]
        assert conn.exec_driver_sql("SELECT status FROM quotes").scalar() == "sent"

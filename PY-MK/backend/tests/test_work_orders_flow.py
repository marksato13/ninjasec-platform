"""36-P-02: de la solicitud a la orden cerrada, con su evento y su auditoría."""

from __future__ import annotations

import pytest

from app.modules.audit.services.audit_service import AuditService
from tests.conftest import API
from tests.work_orders_util import AuditLog, Caso, Quote, WorkEvent, WorkOrder, WorkRequest, hoy, timedelta

pytestmark = pytest.mark.usefixtures("seed_data")


def _rastro(db, org):
    ev = db.query(WorkEvent).filter(WorkEvent.organization_id == org).order_by(WorkEvent.id).all()
    au = db.query(AuditLog).filter(AuditLog.organization_id == org,
                                   AuditLog.entity_type.in_(("work_requests", "quotes", "work_orders"))).all()
    return [e.to_status for e in ev], sorted(a.action for a in au)


def test_recorrido_completo_con_evento_y_auditoria_por_paso(db, http_client):
    c = Caso(db, http_client)
    oid = c.asignada()
    for quien, estado, extra in ((c.tec, "in_progress", {}), (c.tec, "on_hold", {"note": "Falta pieza"}),
                                 (c.tec, "in_progress", {}), (c.tec, "completed", {"note": "Listo"}),
                                 (c.cli, "in_progress", {"note": "Gotea"}), (c.tec, "completed", {"note": "Corregido"}),
                                 (c.cli, "accepted", {}), (c.admin, "closed", {})):
        r = c.mover(oid, quien, estado, **extra)
        assert r.status_code == 200 and r.json()["status"] == estado, r.text
    eventos, acciones = _rastro(db, c.org)
    assert eventos == ["new", "reviewing", "draft", "sent", "quoted", "approved", "converted", "pending_assignment",
                       "assigned", "in_progress", "on_hold", "in_progress", "completed", "in_progress", "completed",
                       "accepted", "closed"]
    assert len(acciones) == len(eventos)
    o = db.get(WorkOrder, oid)
    assert o.started_at and o.completed_at and o.accepted_at and o.closed_at and o.completion_note == "Corregido"


def test_montos_los_calcula_el_servidor(db, http_client):
    c = Caso(db, http_client)
    _, qid = c.borrador()
    q = c.get(f"/quotes/{qid}", c.admin).json()
    # 200.20 + 4.995 redondeado a 5.00 = 205.20; IGV 18 % = 36.936 redondeado a 36.94.
    assert (q["subtotal"], q["tax"], q["total"]) == ("205.20", "36.94", "242.14")
    r = http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(with_igv=False, currency="USD"), headers=c.admin)
    assert r.json()["total"] == "205.20" and r.json()["currency"] == "USD" and len(r.json()["items"]) == 2
    enorme = c.cotizacion(items=[{"kind": "labor", "description": "x", "quantity": "100000",
                                  "unit_price": "10000000"}])
    assert http_client.put(f"{API}/quotes/{qid}", json=enorme, headers=c.admin).status_code == 422
    for malo in ({"quantity": "0"}, {"unit_price": "-1"}, {"kind": "otro"}, {"description": "  "}):
        item = {"kind": "labor", "description": "x", "quantity": "1", "unit_price": "1", **malo}
        assert http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(items=[item]),
                               headers=c.admin).status_code == 422, malo


def test_segunda_aprobacion_se_rechaza_y_hay_una_sola_orden(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.enviada()
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "approved"}).status_code == 200
    for quien in (c.cli, c.admin):
        assert c.post(f"/quotes/{qid}/decision", quien, {"decision": "approved", "note": "x"}).status_code == 409
    assert db.query(WorkOrder).filter(WorkOrder.quote_id == qid).count() == 1
    # Aprobada, no se edita ni se reemplaza (R-04).
    assert http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(), headers=c.admin).status_code == 409
    assert c.post(f"/quotes/{qid}/versions", c.admin).status_code == 409
    assert c.post(f"/work-requests/{rid}/quotes", c.admin, c.cotizacion()).status_code == 409


def test_el_admin_decide_con_nota(db, http_client):
    c = Caso(db, http_client)
    _, qid = c.enviada()
    assert c.post(f"/quotes/{qid}/decision", c.admin, {"decision": "approved", "note": "  "}).status_code == 422
    db.expire_all()
    assert db.get(Quote, qid).status == "sent"
    r = c.post(f"/quotes/{qid}/decision", c.admin, {"decision": "approved", "note": "Por teléfono"})
    assert r.status_code == 200 and r.json()["decision_note"] == "Por teléfono"


def test_vencida_no_se_aprueba_y_admite_version_nueva(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.enviada()
    db.get(Quote, qid).valid_until = hoy() - timedelta(days=1)
    db.commit()
    assert c.get(f"/quotes/{qid}", c.cli).json()["status"] == "expired"
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "approved"}).status_code == 409
    db.expire_all()
    assert db.get(Quote, qid).status == "expired" and db.get(WorkRequest, rid).status == "reviewing"
    assert db.query(WorkOrder).filter(WorkOrder.quote_id == qid).count() == 0
    r = c.post(f"/quotes/{qid}/versions", c.admin)
    assert r.status_code == 201 and r.json()["version"] == 2 and r.json()["total"] == "242.14"
    db.expire_all()
    assert db.get(Quote, qid).status == "superseded"


def test_vence_hoy_todavia_se_aprueba(db, http_client):
    c = Caso(db, http_client)
    _, qid = c.enviada()
    db.get(Quote, qid).valid_until = hoy()
    db.commit()
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "approved"}).status_code == 200


def test_version_nueva_reemplaza_a_la_enviada(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.enviada()
    r = c.post(f"/quotes/{qid}/versions", c.admin)
    assert r.status_code == 201, r.text
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "approved"}).status_code == 409
    assert c.post(f"/quotes/{r.json()['id']}/send", c.admin).status_code == 200
    assert db.get(WorkRequest, rid).status == "quoted"


def test_rechazada_vuelve_a_revision(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.enviada()
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "rejected"}).status_code == 200
    db.expire_all()
    assert db.get(WorkRequest, rid).status == "reviewing"
    assert c.post(f"/quotes/{qid}/versions", c.admin).json()["version"] == 2


def test_lo_que_no_se_envia(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.borrador()
    assert c.post(f"/work-requests/{rid}/quotes", c.admin, c.cotizacion()).status_code == 409
    assert c.post(f"/work-requests/{rid}/status", c.admin, {"status": "discarded", "note": "x"}).status_code == 409
    http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(items=[]), headers=c.admin)
    assert c.post(f"/quotes/{qid}/send", c.admin).status_code == 409
    ayer = (hoy() - timedelta(days=1)).isoformat()
    http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(valid_until=ayer), headers=c.admin)
    assert c.post(f"/quotes/{qid}/send", c.admin).status_code == 409
    http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(), headers=c.admin)
    assert c.post(f"/quotes/{qid}/send", c.admin).status_code == 200
    assert c.post(f"/quotes/{qid}/send", c.admin).status_code == 409


@pytest.mark.parametrize("estado", ["on_hold", "completed", "accepted", "closed"])
def test_no_se_salta_pasos(db, http_client, estado):
    c = Caso(db, http_client)
    oid = c.asignada()
    for quien in (c.admin, c.tec, c.cli):
        assert c.mover(oid, quien, estado, note="x").status_code == 409
    db.expire_all()
    assert db.get(WorkOrder, oid).status == "assigned"


def test_cancelar_exige_nota_y_solo_antes_de_empezar(db, http_client):
    c = Caso(db, http_client)
    oid = c.asignada()
    assert c.mover(oid, c.admin, "cancelled").status_code == 422
    assert c.mover(oid, c.admin, "in_progress").status_code == 409  # solo el técnico (R-13)
    c.mover(oid, c.tec, "in_progress")
    assert c.mover(oid, c.admin, "cancelled", note="tarde").status_code == 409
    assert c.post(f"/work-orders/{oid}/assign", c.admin, {"assigned_to": c.tec2_u.id}).status_code == 409
    db.expire_all()
    assert db.get(WorkOrder, oid).assigned_to == c.tec_u.id
    otra = c.orden()
    assert c.mover(otra, c.admin, "cancelled", note="Desistió").status_code == 200


def test_si_falla_la_auditoria_no_cambia_nada(db, http_client, monkeypatch):
    c = Caso(db, http_client)
    _, qid = c.enviada()
    antes = _rastro(db, c.org)

    def falla(*a, **k):
        raise RuntimeError("sin auditoría")

    monkeypatch.setattr(AuditService, "record", falla)
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "approved"}).status_code == 500
    db.rollback()
    db.expire_all()
    assert db.get(Quote, qid).status == "sent" and _rastro(db, c.org) == antes
    assert db.query(WorkOrder).filter(WorkOrder.quote_id == qid).count() == 0

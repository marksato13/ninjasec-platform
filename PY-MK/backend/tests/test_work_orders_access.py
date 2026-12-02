"""36-P-02: quién ve y quién toca solicitudes, cotizaciones y órdenes."""

from __future__ import annotations

import pytest

from app.db.models.enums import RoleCode
from tests.conftest import API
from tests.work_orders_util import Caso, usuario

# Los roles base los crea seed_data: se piden antes para no duplicarlos.
pytestmark = pytest.mark.usefixtures("seed_data")

MONTOS = ("total", "subtotal", "unit_price", "line_total", "tax")


def _todas_404(c, quien, rid, qid, oid):
    for ruta in (f"/work-requests/{rid}", f"/quotes/{qid}", f"/work-orders/{oid}"):
        assert c.get(ruta, quien).status_code == 404, ruta
    assert c.post(f"/quotes/{qid}/decision", quien, {"decision": "approved", "note": "x"}).status_code == 404
    assert c.mover(oid, quien, "accepted", note="x").status_code == 404


def test_tecnico_solo_ve_sus_ordenes_y_sin_montos(db, http_client):
    c = Caso(db, http_client)
    oid = c.asignada()
    suya = c.get(f"/work-orders/{oid}", c.tec)
    assert suya.status_code == 200 and suya.json()["items"][0]["description"] == "Instalar"
    assert not any(f'"{m}"' in suya.text for m in MONTOS) and "100.10" not in suya.text
    assert [o["id"] for o in c.get("/work-orders", c.tec).json()] == [oid]

    assert c.get(f"/work-orders/{oid}", c.tec2).status_code == 404
    assert c.get("/work-orders", c.tec2).json() == []
    assert c.get(f"/work-orders?assigned_to={c.tec_u.id}", c.tec2).json() == []
    for estado in ("in_progress", "on_hold", "completed", "cancelled"):
        assert c.mover(oid, c.tec2, estado, note="x").status_code == 404
    # Al reasignarla, el primero deja de verla.
    c.post(f"/work-orders/{oid}/assign", c.admin, {"assigned_to": c.tec2_u.id})
    assert c.get(f"/work-orders/{oid}", c.tec).status_code == 404


def test_tecnico_no_entra_en_lo_comercial(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.enviada()
    for ruta in ("/work-requests", f"/work-requests/{rid}", "/quotes", f"/quotes/{qid}"):
        assert c.get(ruta, c.tec).status_code == 403, ruta
    assert c.post(f"/quotes/{qid}/decision", c.tec, {"decision": "approved"}).status_code == 403


def test_otra_organizacion_y_otro_cliente_reciben_404(db, http_client):
    c, x = Caso(db, http_client), Caso(db, http_client)
    rid, qid = c.enviada()
    oid = c.asignada()
    _todas_404(c, x.admin, rid, qid, oid)
    _todas_404(c, x.cli, rid, qid, oid)
    _todas_404(c, c.cli_otro, rid, qid, oid)
    assert c.get(f"/work-orders/{oid}", x.tec).status_code == 404
    for quien in (x.admin, x.cli, c.cli_otro):
        for ruta in ("/work-requests", "/quotes", "/work-orders"):
            assert c.get(ruta, quien).json() == [], ruta
    assert c.post(f"/work-requests/{rid}/status", x.admin, {"status": "reviewing"}).status_code == 404
    assert c.post(f"/work-requests/{rid}/quotes", x.admin, c.cotizacion()).status_code == 404
    for ruta in ("send", "versions"):
        assert c.post(f"/quotes/{qid}/{ruta}", x.admin).status_code == 404
    assert http_client.put(f"{API}/quotes/{qid}", json=c.cotizacion(), headers=x.admin).status_code == 404
    # Ni se asigna a un técnico ajeno, ni se abre una solicitud para un cliente o una sede ajenos.
    assert c.post(f"/work-orders/{oid}/assign", c.admin, {"assigned_to": x.tec_u.id}).status_code == 404
    assert c.post("/work-requests", c.admin, {"title": "Algo", "client_id": x.cliente.id}).status_code == 404
    assert c.post("/work-requests", c.cli, {"title": "Algo", "site_id": c.sede_otra.id}).status_code == 404


def test_cliente_no_ve_borradores_ni_gestiona(db, http_client):
    c = Caso(db, http_client)
    rid, qid = c.borrador()
    assert c.get(f"/quotes/{qid}", c.cli).status_code == 404
    assert c.get("/quotes", c.cli).json() == []
    assert c.post(f"/quotes/{qid}/decision", c.cli, {"decision": "approved"}).status_code == 404
    c.post(f"/quotes/{qid}/send", c.admin)
    vista = c.get(f"/quotes/{qid}", c.cli).json()
    assert vista["status"] == "sent" and [e["to_status"] for e in vista["events"]] == ["sent"]
    assert c.post(f"/work-requests/{rid}/status", c.cli, {"status": "discarded", "note": "x"}).status_code == 403
    assert c.post(f"/quotes/{qid}/versions", c.cli).status_code == 403
    assert c.post(f"/quotes/{qid}/send", c.cli).status_code == 403
    oid = c.orden()
    assert c.post(f"/work-orders/{oid}/assign", c.cli, {"assigned_to": c.tec_u.id}).status_code == 403
    orden = c.get(f"/work-orders/{oid}", c.cli).json()
    assert "assigned_to" not in orden and "contact_phone" not in orden and "line_id" not in orden
    lista = c.get("/work-orders", c.cli)
    assert lista.json()[0]["id"] == oid and "assigned_to" not in lista.text and "contact_phone" not in lista.text


def test_el_cliente_no_elige_la_empresa(db, http_client):
    c = Caso(db, http_client)
    r = c.post("/work-requests", c.cli, {"title": "Para otro", "client_id": c.otro.id})
    assert r.status_code == 201 and r.json()["client_id"] == c.cliente.id
    _, suelto = usuario(db, http_client, c.org, RoleCode.CLIENT)
    assert c.get("/work-requests", suelto).json() == []
    assert c.post("/work-requests", suelto, {"title": "Sin empresa"}).status_code == 404


def test_solo_se_asigna_a_un_colaborador_activo(db, http_client):
    c = Caso(db, http_client)
    oid = c.orden()
    inactivo, _ = usuario(db, http_client, c.org, RoleCode.COLLABORATOR, activo=False)
    for malo in (c.admin_u.id, inactivo.id):
        assert c.post(f"/work-orders/{oid}/assign", c.admin, {"assigned_to": malo}).status_code == 422


def test_las_notas_internas_no_llegan_al_cliente(db, http_client):
    c = Caso(db, http_client)
    oid = c.asignada()
    c.mover(oid, c.tec, "in_progress")
    c.mover(oid, c.tec, "on_hold", note="Falta repuesto interno", internal=True)
    c.mover(oid, c.tec, "in_progress")
    c.mover(oid, c.tec, "completed", note="Cierre interno", internal=True)
    assert "Falta repuesto interno" in c.get(f"/work-orders/{oid}", c.admin).text
    texto = c.get(f"/work-orders/{oid}", c.cli).text
    assert "interno" not in texto
    # El cliente no puede esconder su propia observación al equipo.
    c.mover(oid, c.cli, "in_progress", note="No funciona", internal=True)
    assert "No funciona" in c.get(f"/work-orders/{oid}", c.cli).text


def test_sin_sesion(http_client):
    for ruta in ("/work-requests", "/quotes", "/work-orders"):
        assert http_client.get(f"{API}{ruta}").status_code in (401, 403)

"""35-P-06: el acta de conformidad sale de las pruebas aprobadas, en borrador e interna."""

from __future__ import annotations

import json
from datetime import datetime
from uuid import uuid4

from app.db.models.audit_log import AuditLog
from app.db.models.acceptance_case import AcceptanceCase
from app.db.models.organization import Organization
from app.db.models.project_member import ProjectMember
from app.db.models.requirement_version import RequirementVersion
from app.modules.acceptance.acta import PENDIENTE, texto_del_acta
from tests.conftest import API
from tests.test_cliente_no_ve_borradores import _auth
from tests.test_pruebas_de_aceptacion import URL, _cliente, _colaborador, _crear


def _acta(c, token, pid):
    return c.post(f"{URL}/projects/{pid}/acta", headers=_auth(token))


def _listo(db, c, seed_data, admin, titulos=("Pagar con tarjeta",)):
    token, p = _cliente(db, c, seed_data)
    for t in titulos:
        assert _crear(c, admin, p.id, title=t).status_code == 201
    for caso in c.get(f"{URL}/projects/{p.id}", headers=_auth(admin)).json()["cases"]:
        assert c.post(f"{URL}/{caso['id']}/decision", json={"decision": "aprobado"},
                      headers=_auth(token)).status_code == 200
    return token, p


def test_flujo_completo_hasta_que_el_cliente_aprueba(db, http_client, seed_data, admin_token):
    token, p = _listo(db, http_client, seed_data, admin_token, ("Pagar con tarjeta", "Ver el pedido"))
    db.add(RequirementVersion(organization_id=p.organization_id, project_id=p.id, number=3, status="aprobado",
                              decided_at=datetime(2026, 11, 30, 2, 0)))
    db.add(RequirementVersion(organization_id=p.organization_id, project_id=p.id, number=4, status="borrador"))
    db.commit()
    r = _acta(http_client, admin_token, p.id)
    assert r.status_code == 201, r.text
    d = r.json()
    assert (d["status"], d["visibility"], d["enabled"], d["client_decision"]) == ("draft", "internal", True, None)
    texto = d["preview_md"]
    assert p.name in texto and "1. Pagar con tarjeta (aprobado el " in texto and "2. Ver el pedido" in texto
    assert "2 de 2" in texto and PENDIENTE in texto
    # 02:00 UTC del 30 es el 29 en Lima; el borrador posterior no cuenta.
    assert "versión 3, aprobada el 29/11/2026" in texto
    log = db.query(AuditLog).filter_by(action="project_doc.acta_generated", entity_id=str(d["id"])).one()
    assert log.organization_id == p.organization_id and len(json.loads(log.metadata_json)["cases"]) == 2

    def visibles():
        return [x["id"] for x in http_client.get(f"{API}/project-docs", headers=_auth(token)).json()]
    decidir = f"{API}/project-docs/{d['id']}/client-decision"
    assert d["id"] not in visibles()
    assert http_client.post(decidir, json={"decision": "approved"}, headers=_auth(token)).status_code == 404
    r = http_client.put(f"{API}/project-docs/{d['id']}", json={"status": "active", "visibility": "client"},
                        headers=_auth(admin_token))
    assert r.status_code == 200 and d["id"] in visibles()
    assert http_client.post(decidir, json={"decision": "approved"}, headers=_auth(token)).status_code == 200


def test_no_sin_casos_ni_con_uno_sin_aprobar(db, http_client, seed_data, admin_token):
    _, p = _cliente(db, http_client, seed_data)
    assert _acta(http_client, admin_token, p.id).status_code == 409
    _, p = _listo(db, http_client, seed_data, admin_token)
    assert _crear(http_client, admin_token, p.id, title="Uno nuevo").status_code == 201
    assert _acta(http_client, admin_token, p.id).status_code == 409


def test_una_sola_vigente_y_otra_si_se_deshabilita(db, http_client, seed_data, admin_token):
    _, p = _listo(db, http_client, seed_data, admin_token)
    primera = _acta(http_client, admin_token, p.id).json()["id"]
    assert _acta(http_client, admin_token, p.id).status_code == 409
    http_client.post(f"{API}/project-docs/{primera}/toggle", json={"enabled": False}, headers=_auth(admin_token))
    r = _acta(http_client, admin_token, p.id)
    assert r.status_code == 201 and r.json()["id"] != primera
    # El acta de un proyecto no estorba a otro.
    _, otro = _listo(db, http_client, seed_data, admin_token)
    assert _acta(http_client, admin_token, otro.id).status_code == 201


def test_quien_puede(db, http_client, seed_data, admin_token, collaborator_token):
    token, p = _listo(db, http_client, seed_data, admin_token)
    assert http_client.post(f"{URL}/projects/{p.id}/acta").status_code == 401
    assert _acta(http_client, token, p.id).status_code == 403
    assert _acta(http_client, collaborator_token, p.id).status_code == 404
    m = ProjectMember(project_id=p.id, user_id=_colaborador(db).id, can_publish_docs=False)
    db.add(m)
    db.commit()
    assert _acta(http_client, collaborator_token, p.id).status_code == 403
    m.can_publish_docs = True
    db.commit()
    assert _acta(http_client, collaborator_token, p.id).status_code == 201


def test_otra_organizacion_y_otro_cliente_404(db, http_client, seed_data, admin_token):
    _, ajeno = _listo(db, http_client, seed_data, admin_token)
    otro_token, _ = _cliente(db, http_client, seed_data)
    assert _acta(http_client, otro_token, ajeno.id).status_code == 404
    o = Organization(name=f"Otra {uuid4().hex[:6]}", slug=f"otra-{uuid4().hex[:6]}")
    db.add(o)
    db.flush()
    ajeno.organization_id = o.id
    db.commit()
    assert _acta(http_client, admin_token, ajeno.id).status_code == 404
    assert _acta(http_client, admin_token, 999999).status_code == 404


def test_muchos_casos_caben_y_dice_cuantos_faltan(db, http_client, seed_data):
    _, p = _cliente(db, http_client, seed_data)
    casos = [AcceptanceCase(title="T" * 200, decided_at=datetime(2026, 11, 30, 12)) for _ in range(40)]
    texto = texto_del_acta(db, p, casos)
    mostrados = texto.count("(aprobado el 30/11/2026)")
    assert len(texto) <= 4000 and 0 < mostrados < 40
    assert f"Y {40 - mostrados} casos más" in texto and "40 de 40" in texto and "## Declaración" in texto
    # Un salto de línea en el título no abre otro apartado.
    assert "\n# X" not in texto_del_acta(db, p, [AcceptanceCase(title="a\n# X")])
    assert "Y 0 casos" not in texto_del_acta(db, p, casos[:1])

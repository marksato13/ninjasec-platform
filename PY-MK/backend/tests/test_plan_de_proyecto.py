"""Plan de un proyecto: revisiones, cierre con evidencia, fase y permisos."""

from __future__ import annotations

from uuid import uuid4

import pytest
from sqlalchemy import select

from app.db.models.audit_log import AuditLog
from app.db.models.doc_type import DocType
from app.db.models.project import Project
from app.db.models.project_doc import ProjectDoc
from app.db.models.project_member import ProjectMember
from app.db.models.project_tracking import ProjectUpdate
from app.db.models.user import User
from app.modules.docs.plantillas import TIPOS_COMERCIALES
from tests.conftest import API
from tests.test_repositorios_de_proyecto import _con_proyecto

pytestmark = pytest.mark.usefixtures("seed_data")
PASOS = [{"code": "uno", "title": "Primer paso", "phase": "diagnostico", "closure_rule": "El cliente confirma"},
         {"code": "dos", "title": "Segundo paso", "phase": "implementacion", "closure_rule": "Se probó en vivo"}]


def _preparar(db):
    e = _con_proyecto(db)
    e.plan = f"{API}/projects/{e.proyecto}/plan"
    tipo = DocType(name=f"Tipo {uuid4().hex[:8]}")
    db.add(tipo)
    db.flush()
    doc = ProjectDoc(project_id=e.proyecto, doc_type_id=tipo.id, title="Acta", github_url="https://github.com/x/acta")
    vacio = ProjectDoc(project_id=e.proyecto, doc_type_id=tipo.id, title="Sin archivo")
    e.colab = db.scalar(select(User.id).where(User.organization_id == e.org, User.full_name == "colab"))
    db.add_all([doc, vacio, ProjectMember(project_id=e.proyecto, user_id=e.colab)])
    db.flush()
    e.doc, e.vacio = doc.id, vacio.id
    db.commit()
    return e


@pytest.fixture
def e(db):
    return _preparar(db)


def _plantilla(c, e, formality="media", **datos):
    r = c.post(f"{API}/workflow-templates", headers=e.h["sup"], json={
        "code": f"p-{uuid4().hex[:8]}", "name": "Procedimiento", "formality": formality, "steps": PASOS, **datos})
    assert r.status_code == 201, r.text
    c.post(f"{API}/workflow-templates/{r.json()['id']}/publish", headers=e.h["sup"])
    return r.json()["id"]


def _aprobado(c, e, formality="media"):
    r = c.post(f"{e.plan}/draft", json={"template_version_id": _plantilla(c, e, formality)}, headers=e.h["dev"])
    assert r.status_code == 201, r.text
    r = _aprobar(c, e)
    assert r.status_code == 200, r.text
    return r.json()


def _version(c, e):
    return c.get(e.plan, headers=e.h["sup"]).json()["draft"]["edit_version"]


def _aprobar(c, e):
    return c.post(f"{e.plan}/draft/approve", json={"edit_version": _version(c, e)}, headers=e.h["dev"])


def _editar(c, e, steps, formality="basica", version=None):
    return c.put(f"{e.plan}/draft", headers=e.h["dev"], json={
        "edit_version": version or _version(c, e), "formality_level": formality, "steps": steps})


def _campos(pasos):
    return [{c: s[c] for c in ("id", "title", "phase", "required", "closure_rule", "evidence")} for s in pasos]


def _estado(c, e, paso, quien="dev", **datos):
    return c.post(f"{e.plan}/steps/{paso}/status", json=datos, headers=e.h[quien])


def _fase(db, e):
    db.expire_all()
    return db.scalar(select(Project.phase).where(Project.id == e.proyecto).execution_options(todas_las_lineas=True))


def test_sin_plan(http_client, e):
    r = http_client.get(e.plan, headers=e.h["dev"]).json()
    assert (r["approved"], r["draft"], r["next_action"]) == (None, None, None)


def test_de_la_plantilla_al_plan(http_client, e):
    v = _aprobado(http_client, e)
    assert [s["title"] for s in v["approved"]["steps"]] == ["Primer paso", "Segundo paso"]
    assert v["next_action"]["missing"] == ["owner", "due", "evidence"] and v["required_total"] == 2
    # Una versión nueva de la plantilla no toca este plan.
    t = v["approved"]["template_version_id"]
    n = http_client.post(f"{API}/workflow-templates/{t}/versions", headers=e.h["sup"]).json()["id"]
    assert http_client.put(f"{API}/workflow-templates/{n}", headers=e.h["sup"], json={
        "name": "Otro", "formality": "alta", "steps": [{**PASOS[0], "title": "Cambiado"}]}).status_code == 200
    assert http_client.post(f"{API}/workflow-templates/{n}/publish", headers=e.h["sup"]).status_code == 200
    assert http_client.get(e.plan, headers=e.h["dev"]).json()["approved"] == v["approved"]


def test_que_plantillas_valen(http_client, db, e):
    otra = _preparar(db)
    ajena = _plantilla(http_client, otra)
    borrador = http_client.post(f"{API}/workflow-templates", headers=e.h["sup"], json={
        "code": "sin-publicar", "name": "Procedimiento", "formality": "media", "steps": PASOS}).json()["id"]
    for t, espera in ((ajena, 404), (borrador, 409)):
        assert http_client.post(f"{e.plan}/draft", json={"template_version_id": t}, headers=e.h["dev"]).status_code == espera
    assert http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"]).status_code == 201
    assert http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"]).status_code == 409
    # Vacío no se aprueba.
    assert _aprobar(http_client, e).status_code == 409
    assert http_client.delete(f"{e.plan}/draft", headers=e.h["dev"]).json()["draft"] is None


def test_cerrar_con_evidencia_mueve_la_fase(http_client, db, e):
    uno, dos = (s["id"] for s in _aprobado(http_client, e)["approved"]["steps"])
    otra = _preparar(db)
    assert _estado(http_client, e, uno, status="done").status_code == 422
    assert _estado(http_client, e, uno, status="done", note="Hecho").status_code == 422
    assert _estado(http_client, e, uno, status="done", evidence_doc_id=otra.doc).status_code == 404
    assert _estado(http_client, e, uno, status="done", evidence_doc_id=e.vacio).status_code == 422
    r = _estado(http_client, e, uno, status="done", evidence_doc_id=e.doc)
    assert r.status_code == 200, r.text
    hecho = r.json()["approved"]["steps"][0]
    assert (hecho["evidence_ref"], hecho["evidence_title"]) == ("https://github.com/x/acta", "Acta")
    assert r.json()["next_action"]["step_id"] == dos and _fase(db, e) == "implementacion"
    avisos = db.scalars(select(ProjectUpdate).where(ProjectUpdate.project_id == e.proyecto)
                        .execution_options(todas_las_lineas=True)).all()
    assert [(a.kind, a.phase, a.visible_to_client) for a in avisos] == [("phase_change", "implementacion", True)]
    # A mano ya no se cambia.
    ruta = f"{API}/tracking/projects/{e.proyecto}/phase"
    assert http_client.patch(ruta, json={"phase": "transferencia"}, headers=e.h["dev"]).status_code == 409
    # Reabrir pide motivo, devuelve la fase y no avisa al cliente.
    assert _estado(http_client, e, uno, status="pending").status_code == 422
    r = _estado(http_client, e, uno, status="in_progress", reason="Faltó una firma").json()
    assert r["approved"]["steps"][0]["evidence_doc_id"] is None and _fase(db, e) == "diagnostico"
    assert len(db.scalars(select(ProjectUpdate).where(ProjectUpdate.project_id == e.proyecto)
                          .execution_options(todas_las_lineas=True)).all()) == 1


def test_formalidad_basica_se_cierra_con_nota(http_client, e):
    uno = _aprobado(http_client, e, "basica")["approved"]["steps"][0]["id"]
    assert _estado(http_client, e, uno, status="done").status_code == 422
    assert _estado(http_client, e, uno, status="done", note="Reunión hecha").status_code == 200


def test_responsable_y_permisos(http_client, db, e):
    uno, dos = (s["id"] for s in _aprobado(http_client, e, "basica")["approved"]["steps"])
    otra = _preparar(db)
    ruta = f"{e.plan}/steps/{uno}/assignment"
    assert http_client.put(ruta, json={"owner_user_id": otra.colab}, headers=e.h["dev"]).status_code == 404
    r = http_client.put(ruta, json={"owner_user_id": e.colab, "due_at": "2020-01-31"}, headers=e.h["dev"])
    assert r.status_code == 200, r.text
    assert (r.json()["next_action"]["owner_name"], r.json()["next_action"]["overdue"]) == ("colab", True)
    assert http_client.put(ruta, json={}, headers=e.h["colab"]).status_code == 403
    assert _estado(http_client, e, uno, "colab", status="blocked").status_code == 422
    r = _estado(http_client, e, uno, "colab", status="blocked", reason="Falta acceso")
    assert r.json()["next_action"]["blocked_reason"] == "Falta acceso" and r.json()["draft"] is None
    assert _estado(http_client, e, dos, "colab", status="in_progress").status_code == 403
    assert _estado(http_client, e, uno, "colab", status="skipped", reason="No aplica").status_code == 403
    assert _estado(http_client, e, uno, status="skipped", reason="No aplica").status_code == 200
    assert _estado(http_client, e, uno, "colab", status="pending", reason="Reabro").status_code == 403
    assert http_client.put(ruta, json={}, headers=e.h["dev"]).status_code == 409
    assert http_client.get(e.plan).status_code == 401
    for h, espera in ((e.h["cli"], 403), (e.h["sec"], 404), (otra.h["sup"], 404), (otra.h["colab"], 404)):
        assert http_client.get(e.plan, headers=h).status_code == espera
        assert _estado_con(http_client, e, dos, h) == espera
    for h, espera in ((e.h["colab"], 403), (e.h["sec"], 404), (otra.h["sup"], 404)):
        assert http_client.post(f"{e.plan}/draft", json={}, headers=h).status_code == espera
        assert http_client.put(f"{e.plan}/draft", headers=h, json={
            "edit_version": 1, "formality_level": "alta", "steps": []}).status_code == espera
        assert http_client.post(f"{e.plan}/draft/approve", json={"edit_version": 1}, headers=h).status_code == espera
        assert http_client.delete(f"{e.plan}/draft", headers=h).status_code == espera


def _estado_con(c, e, paso, h):
    return c.post(f"{e.plan}/steps/{paso}/status", json={"status": "in_progress"}, headers=h).status_code


def test_revision_conserva_el_avance(http_client, e):
    v = _aprobado(http_client, e, "basica")
    uno, dos = (s["id"] for s in v["approved"]["steps"])
    assert http_client.post(f"{e.plan}/draft", json={"template_version_id": v["approved"]["template_version_id"]},
                            headers=e.h["dev"]).status_code == 409
    d = http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"]).json()["draft"]
    # Se cierra después de abrir el borrador: al aprobar, el avance viene igual.
    _estado(http_client, e, uno, status="done", note="Reunión hecha")
    _estado(http_client, e, dos, status="blocked", reason="Falta acceso")
    limpio = _campos(d["steps"])
    for mal in ([{**limpio[0], "title": "Otro título"}, limpio[1]], limpio[1:]):
        assert _editar(http_client, e, mal).status_code == 200
        assert _aprobar(http_client, e).status_code == 409
    # El paso quitado ya no está en el borrador: se descarta y se abre otro.
    assert _editar(http_client, e, limpio).status_code == 409
    http_client.delete(f"{e.plan}/draft", headers=e.h["dev"])
    limpio = _campos(http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"]).json()["draft"]["steps"])
    nuevo = {"title": "Entrega final", "phase": "transferencia", "closure_rule": "Acta firmada"}
    r = _editar(http_client, e, [limpio[0], {**limpio[1], "closure_rule": "Se probó y se midió"}, nuevo])
    assert r.status_code == 200, r.text
    v = _aprobar(http_client, e).json()
    # El bloqueo era de otra definición del paso: empieza de nuevo.
    assert [(s["title"], s["status"], s["blocked_reason"]) for s in v["approved"]["steps"]] == [
        ("Primer paso", "done", None), ("Segundo paso", "pending", None), ("Entrega final", "pending", None)]
    assert (v["required_closed"], v["draft"]) == (1, None)
    # Los pasos de la revisión anterior ya no se tocan.
    assert _estado(http_client, e, dos, status="in_progress").status_code == 404


def test_subir_la_formalidad_pide_evidencia_de_lo_cerrado(http_client, e):
    uno = _aprobado(http_client, e, "basica")["approved"]["steps"][0]["id"]
    _estado(http_client, e, uno, status="done", note="Reunión hecha")
    d = http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"]).json()["draft"]
    assert _editar(http_client, e, _campos(d["steps"]), "media").status_code == 200
    assert _aprobar(http_client, e).status_code == 409
    _estado(http_client, e, uno, status="in_progress", reason="Falta el acta")
    assert _estado(http_client, e, uno, status="done", evidence_doc_id=e.doc).status_code == 200
    assert _aprobar(http_client, e).json()["approved"]["formality_level"] == "media"


def test_una_copia_vieja_del_borrador_no_se_guarda(http_client, e):
    http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"])
    a = {"title": "Entrega", "phase": "transferencia", "closure_rule": "Acta firmada"}
    assert _editar(http_client, e, [a], version=1).status_code == 200
    assert _editar(http_client, e, [], version=1).status_code == 409
    viejo = http_client.post(f"{e.plan}/draft/approve", json={"edit_version": 1}, headers=e.h["dev"])
    assert viejo.status_code == 409 and _aprobar(http_client, e).status_code == 200


def test_documento_comercial_y_enlace_que_no_es_enlace(http_client, db, e):
    uno = _aprobado(http_client, e)["approved"]["steps"][0]["id"]
    _estado(http_client, e, uno, status="done", evidence_doc_id=e.doc)
    nombre = sorted(TIPOS_COMERCIALES)[0]
    tipo = db.scalar(select(DocType).where(DocType.name == nombre)) or DocType(name=nombre)
    db.add(tipo)
    db.flush()
    doc = db.get(ProjectDoc, e.doc)
    doc.doc_type_id = tipo.id
    db.commit()
    paso = http_client.get(e.plan, headers=e.h["colab"]).json()["approved"]["steps"][0]
    assert (paso["status"], paso["evidence_doc_id"], paso["evidence_title"], paso["evidence_ref"]) == ("done", None, None, None)
    assert http_client.get(e.plan, headers=e.h["dev"]).json()["approved"]["steps"][0]["evidence_doc_id"] == e.doc
    _estado(http_client, e, uno, status="pending", reason="Otra evidencia")
    assert _estado(http_client, e, uno, status="done", evidence_doc_id=e.doc).status_code == 422
    vacio = db.get(ProjectDoc, e.vacio)
    vacio.github_url = "pendiente de subir"
    db.commit()
    assert _estado(http_client, e, uno, status="done", evidence_doc_id=e.vacio).status_code == 422


def test_motivo_largo_cabe_en_la_auditoria(http_client, db, e):
    uno = _aprobado(http_client, e)["approved"]["steps"][0]["id"]
    assert _estado(http_client, e, uno, status="blocked", reason="ñ\n\"" * 160).status_code == 200
    largos = db.scalars(select(AuditLog.metadata_json).where(AuditLog.organization_id == e.org)
                        .execution_options(todas_las_lineas=True)).all()
    assert all(len(m or "") <= 1000 for m in largos)


def test_el_borrador_sigue_las_fases(http_client, e):
    http_client.post(f"{e.plan}/draft", json={}, headers=e.h["dev"])
    a = {"title": "Entrega", "phase": "transferencia", "closure_rule": "Acta firmada"}
    for mal in ([a, {**a, "phase": "diagnostico"}], [{**a, "phase": "otra"}]):
        assert _editar(http_client, e, mal).status_code == 422


def test_con_plan_no_se_borra_el_proyecto(http_client, db, e):
    _aprobado(http_client, e)
    r = http_client.delete(f"{API}/projects/{e.proyecto}", headers=e.h["sup"])
    assert r.status_code == 409 and "plan" in r.text

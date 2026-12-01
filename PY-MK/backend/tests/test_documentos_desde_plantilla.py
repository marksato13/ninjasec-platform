"""35-P-06: propuesta, alcance, acta de inicio y cotización, en borrador e internos."""

from __future__ import annotations

import json
from datetime import date, datetime
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.security import create_access_token
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.client_profile import ClientProfile
from app.db.models.doc_type import DocType
from app.db.models.enums import ClientStatus, RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.payment_milestone import PaymentMilestone
from app.db.models.project import Project
from app.db.models.project_doc import ProjectDoc
from app.db.models.project_member import ProjectMember
from app.db.models.requirement_version import RequirementItem, RequirementVersion
from app.db.models.role import Role
from app.db.models.user import User
from app.modules.acceptance.acta import PENDIENTE
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
U = f"{API}/project-docs"
COL, ADM, SUP, CLI = RoleCode.COLLABORATOR, RoleCode.ADMIN, RoleCode.SUPER_ADMIN, RoleCode.CLIENT
TODAS = ("propuesta", "alcance", "acta_inicio", "cotizacion")


def _h(u):
    return {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': u.role_code.value})}"}


def _usuario(db, org, rol, nombre=None):
    fila = db.query(Role).filter_by(code=rol.value).first()
    if fila is None:
        fila = Role(code=rol.value, name=rol.value)
        db.add(fila)
        db.flush()
    u = User(organization_id=org, role_id=fila.id, role_code=rol, full_name=nombre or rol.value, password_hash="x",
             email=f"d-{uuid4().hex[:10]}@ninjasec.local", status=UserStatus.ACTIVE, is_active=True)
    db.add(u)
    db.commit()
    return u


def _escenario(db, *, datos=True):
    o = Organization(name=f"D {uuid4().hex[:8]}", slug=f"d-{uuid4().hex[:8]}")
    db.add(o)
    db.commit()
    u = {r: _usuario(db, o.id, r) for r in RoleCode}
    c = Client(organization_id=o.id, company_name="Empresa Uno", commercial_status=ClientStatus.ACTIVE)
    db.add(c)
    db.flush()
    p = Project(organization_id=o.id, client_id=c.id, name="Tienda", description="Vender\n por internet",
                start_date=date(2026, 12, 1), end_date=date(2027, 2, 1))
    db.add_all([p, ClientProfile(user_id=u[CLI].id, client_id=c.id)])
    db.flush()
    m = ProjectMember(project_id=p.id, user_id=u[COL].id, role_in_project="Desarrollo", can_publish_docs=True)
    db.add(m)
    if datos:
        db.add_all([
            PaymentMilestone(organization_id=o.id, project_id=p.id, title="Anticipo", amount=Decimal("1500.50"),
                             currency="PEN", due_date=date(2026, 12, 5)),
            PaymentMilestone(organization_id=o.id, project_id=p.id, title="Entrega", amount=Decimal("1000"), currency="PEN"),
            PaymentMilestone(organization_id=o.id, project_id=p.id, title="Hosting", amount=Decimal("80"), currency="USD")])
        vs = [RequirementVersion(organization_id=o.id, project_id=p.id, number=n, status=s, decided_at=datetime(2026, 11, 30, 2))
              for n, s in ((1, "observado"), (2, "aprobado"), (3, "borrador"))]
        db.add_all(vs)
        db.flush()
        for v, titulo in zip(vs, ("Viejo", "Pagar con tarjeta", "Futuro")):
            db.add(RequirementItem(organization_id=o.id, version_id=v.id, code="RF-01", kind="funcional", title=titulo,
                                   detail="Detalle", source_note="SOLO-INTERNO"))
        db.add(RequirementItem(organization_id=o.id, version_id=vs[1].id, code="FA-01", kind="fuera", title="App móvil",
                               priority="despues"))
    db.commit()
    return SimpleNamespace(org=o.id, u=u, c=c.id, p=p.id, m=m.id, h={r: _h(x) for r, x in u.items()})


@pytest.fixture
def e(db):
    return _escenario(db)


def _crear(c, e, plantilla, rol=ADM):
    return c.post(f"{U}/from-template", json={"project_id": e.p, "template": plantilla}, headers=e.h[rol])


def _texto(c, e, plantilla):
    r = _crear(c, e, plantilla)
    assert r.status_code == 201, r.text
    d = r.json()
    assert (d["status"], d["visibility"], d["enabled"], d["client_decision"]) == ("draft", "internal", True, None)
    assert "Empresa Uno" in d["preview_md"] and PENDIENTE in d["preview_md"] and "SOLO-INTERNO" not in d["preview_md"]
    return d["preview_md"]


def test_propuesta(http_client, e):
    t = _texto(http_client, e, "propuesta")
    assert "Vender por internet" in t and "- RF-01: Pagar con tarjeta" in t and "App móvil" not in t
    assert "Total: PEN 2,500.50 y USD 80.00" in t and "Inicio: 01/12/2026" in t and "Fin previsto: 01/02/2027" in t


def test_alcance_sale_de_la_version_aprobada(http_client, e):
    t = _texto(http_client, e, "alcance")
    assert "versión 2, aprobada el 29/11/2026" in t  # 02:00 UTC es el día anterior en Lima
    assert "### Funcionales\n- RF-01: Pagar con tarjeta\n### Fuera del alcance\n- FA-01: App móvil (después)" in t
    assert "Viejo" not in t and "Futuro" not in t and "Detalle" not in t and "PEN" not in t


def test_acta_de_inicio(db, http_client, e):
    baja = _usuario(db, e.org, COL, "Persona de baja")
    baja.is_active = False
    db.add(ProjectMember(project_id=e.p, user_id=baja.id))
    otro = Project(organization_id=e.org, name="Otro")
    db.add(otro)
    db.flush()
    db.add(ProjectMember(project_id=otro.id, user_id=_usuario(db, e.org, COL, "Persona ajena").id))
    db.commit()
    t = _texto(http_client, e, "acta_inicio")
    assert "- collaborator, Desarrollo" in t and "Persona de baja" not in t and "Persona ajena" not in t and "versión 2" in t and "PEN" not in t


def test_cotizacion(http_client, e):
    t = _texto(http_client, e, "cotizacion")
    assert ("- Anticipo: PEN 1,500.50, vence el 05/12/2026\n- Entrega: PEN 1,000.00\n- Hosting: USD 80.00"
            "\n\n## Total\n\nPEN 2,500.50 y USD 80.00") in t


def test_sin_datos_no_inventa(db, http_client):
    e = _escenario(db, datos=False)
    for plantilla in ("alcance", "cotizacion"):
        assert _crear(http_client, e, plantilla).status_code == 409
    p = db.get(Project, e.p)
    p.client_id = p.description = p.start_date = p.end_date = None
    db.commit()
    t = _crear(http_client, e, "propuesta").json()["preview_md"]
    assert f"Cliente: {PENDIENTE}" in t and f"Total: {PENDIENTE}" in t and f"Inicio: {PENDIENTE}" in t
    assert f"## Qué se entrega\n\n{PENDIENTE}" in t
    t = _crear(http_client, e, "acta_inicio").json()["preview_md"]
    assert "sin versión aprobada" in t and f"## Objetivo\n\n{PENDIENTE}" in t


def test_uno_vigente_por_tipo_y_queda_auditado(db, http_client, e):
    ids = [_crear(http_client, e, x).json()["id"] for x in TODAS]
    for x in TODAS:
        assert _crear(http_client, e, x).status_code == 409
    http_client.post(f"{U}/{ids[0]}/toggle", json={"enabled": False}, headers=e.h[ADM])
    assert _crear(http_client, e, "propuesta").status_code == 201
    logs = db.query(AuditLog).filter_by(organization_id=e.org, action="project_doc.generated").all()
    assert [json.loads(x.metadata_json)["template"] for x in logs] == [*TODAS, "propuesta"]


def test_lo_que_no_cabe_se_dice(db, http_client, e):
    v = db.query(RequirementVersion).filter_by(project_id=e.p, status="aprobado").one()
    db.add_all([RequirementItem(organization_id=e.org, version_id=v.id, code=f"RF-{i:03}", kind="regla", title="x" * 190)
                for i in range(60)])
    db.commit()
    t = _crear(http_client, e, "alcance").json()["preview_md"]
    escritos = sum(x.startswith("- ") for x in t.splitlines())
    assert len(t) <= 4000 and 5 < escritos < 62
    assert f"\nY {62 - escritos} requisitos más, en la versión 2 del levantamiento." in t and "## Cambios" in t


def test_el_colaborador_no_ve_ni_toca_lo_comercial(db, http_client, e):
    ids = {x: _crear(http_client, e, x).json()["id"] for x in TODAS}
    h = e.h[COL]
    assert {d["id"] for d in http_client.get(U, headers=h).json()} == {ids["alcance"], ids["acta_inicio"]}
    for x in ("propuesta", "cotizacion"):
        i = ids[x]
        assert http_client.put(f"{U}/{i}", json={"title": "Otro"}, headers=h).status_code == 404
        assert http_client.post(f"{U}/{i}/toggle", json={"enabled": False}, headers=h).status_code == 404
        assert http_client.post(f"{U}/{i}/file", files={"file": ("a.pdf", b"%PDF-1.4", "application/pdf")}, headers=h).status_code == 404
        assert http_client.get(f"{U}/{i}/download", headers=h).status_code == 404
        tipo = db.get(ProjectDoc, i).doc_type_id
        assert http_client.post(U, json={"project_id": e.p, "doc_type_id": tipo, "title": "Otra"}, headers=h).status_code == 403
        r = http_client.put(f"{API}/doc-types/{tipo}", json={"name": f"Otro {uuid4().hex}"}, headers=e.h[SUP])
        assert r.status_code == 409
        assert http_client.put(f"{API}/doc-types/{tipo}", json={"is_active": True}, headers=e.h[SUP]).status_code == 200
    # Lo no comercial sigue como antes.
    assert http_client.put(f"{U}/{ids['alcance']}", json={"title": "Alcance"}, headers=h).status_code == 200
    assert {d["id"] for d in http_client.get(U, headers=e.h[ADM]).json()} == set(ids.values())


def test_el_cliente_lo_ve_y_decide_solo_publicado(http_client, e):
    i = _crear(http_client, e, "cotizacion").json()["id"]
    decidir = f"{U}/{i}/client-decision"
    assert http_client.get(U, headers=e.h[CLI]).json() == []
    assert http_client.post(decidir, json={"decision": "approved"}, headers=e.h[CLI]).status_code == 404
    http_client.put(f"{U}/{i}", json={"status": "active", "visibility": "client"}, headers=e.h[ADM])
    assert [d["id"] for d in http_client.get(U, headers=e.h[CLI]).json()] == [i]
    assert http_client.post(decidir, json={"decision": "approved"}, headers=e.h[CLI]).status_code == 200


def test_quien_prepara(db, http_client, e):
    assert _crear(http_client, e, "propuesta", CLI).status_code == 403
    assert http_client.post(f"{U}/from-template", json={"project_id": e.p, "template": "alcance"}).status_code == 401
    for x in ("propuesta", "cotizacion"):
        assert _crear(http_client, e, x, COL).status_code == 403
    assert _crear(http_client, e, "alcance", COL).status_code == 201
    db.get(ProjectMember, e.m).can_publish_docs = False
    db.commit()
    assert _crear(http_client, e, "acta_inicio", COL).status_code == 403
    db.delete(db.get(ProjectMember, e.m))
    db.commit()
    assert _crear(http_client, e, "acta_inicio", COL).status_code == 404
    assert _crear(http_client, e, "acta_inicio", SUP).status_code == 201
    assert _crear(http_client, e, "otra").status_code == 422


def test_otra_organizacion_404(db, http_client, e):
    o = _escenario(db)
    for rol in (SUP, ADM, COL):
        for x in TODAS:
            r = http_client.post(f"{U}/from-template", json={"project_id": o.p, "template": x}, headers=e.h[rol])
            assert r.status_code == 404
    assert db.query(ProjectDoc).filter_by(project_id=o.p).count() == 0
    assert db.query(DocType).filter_by(name="Alcance del proyecto").count() <= 1

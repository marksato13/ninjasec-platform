"""Rutas de formación: línea, a quién se asignan, repositorio protegido y pedidos de acceso.

Lo que no puede romperse: un cliente solo ve lo que le asignaron; el enlace al repositorio
solo lo ve quien está inscrito; pedir acceso exige estar inscrito; otra organización, 404.
"""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.enums import RoleCode
from app.db.models.organization import Organization
from app.db.models.study_plan import StudyEnrollment, StudyPlan, StudyRepoAccessRequest
from tests.test_seguimiento import API, _auth, _token, _usuario, org  # noqa: F401  (fixtures)

REPO = "https://github.com/ninjatech-ejemplo/automatizacion"


@pytest.fixture
def rutas(db, http_client, org):
    otra = db.scalar(select(Organization).where(Organization.slug == "rutas-otra"))
    if otra is None:
        otra = Organization(name="Rutas Otra", slug="rutas-otra")
        db.add(otra)
        db.commit()
    adm = _usuario(db, org, RoleCode.ADMIN, "rutas-admin@x.local")
    col = _usuario(db, org, RoleCode.COLLABORATOR, "rutas-colab@x.local")
    cli = _usuario(db, org, RoleCode.CLIENT, "rutas-cliente@x.local")
    ajeno = _usuario(db, otra, RoleCode.ADMIN, "rutas-ajeno@x.local")

    def plan(slug, **kw):
        p = db.scalar(select(StudyPlan).where(StudyPlan.organization_id == org.id, StudyPlan.slug == slug))
        if p is None:
            p = StudyPlan(organization_id=org.id, slug=slug, name=slug.title(), area="Automatización", **kw)
            db.add(p)
            db.commit()
        return p

    mundo = {
        "auto": plan("ruta-auto", line="automate", provider="ninjatech", audience="ambos", repository_url=REPO),
        "ccna": plan("ruta-ccna", line="infra", vendor="Cisco"),
        "cli": plan("ruta-cliente", line="sec", provider="ninjatech", audience="cliente"),
        "adm": adm, "col": col, "cliente": cli,
        "h": _auth(_token(http_client, adm.email)),
        "hc": _auth(_token(http_client, col.email)),
        "hk": _auth(_token(http_client, cli.email)),
        "hx": _auth(_token(http_client, ajeno.email)),
    }
    yield mundo
    db.query(StudyRepoAccessRequest).delete()
    db.query(StudyEnrollment).filter(StudyEnrollment.user_id.in_([adm.id, col.id, cli.id])).delete()
    db.commit()


def test_filtra_por_linea(http_client, rutas):
    r = http_client.get(f"{API}/study/plans?line=automate", headers=rutas["hc"])
    assert r.status_code == 200, r.text
    slugs = {p["slug"] for p in r.json()}
    assert "ruta-auto" in slugs and "ruta-ccna" not in slugs
    fila = next(p for p in r.json() if p["slug"] == "ruta-auto")
    assert (fila["line"], fila["provider"], fila["has_repository"]) == ("automate", "ninjatech", True)


def test_linea_desconocida_es_422(http_client, rutas):
    assert http_client.get(f"{API}/study/plans?line=marketing", headers=rutas["hc"]).status_code == 422


def test_el_repositorio_no_se_ve_sin_inscribirse(http_client, rutas):
    pid = rutas["auto"].id
    d = http_client.get(f"{API}/study/plans/{pid}", headers=rutas["hc"]).json()
    assert d["repository_url"] is None and d["repository_locked"] is True

    assert http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={}).status_code == 201
    d = http_client.get(f"{API}/study/plans/{pid}", headers=rutas["hc"]).json()
    assert d["repository_url"] == REPO and d["repository_locked"] is False


def test_el_admin_siempre_ve_el_repositorio(http_client, rutas):
    d = http_client.get(f"{API}/study/plans/{rutas['auto'].id}", headers=rutas["h"]).json()
    assert d["repository_url"] == REPO


def test_pedir_acceso_exige_inscripcion(http_client, rutas):
    pid = rutas["auto"].id
    r = http_client.post(f"{API}/study/plans/{pid}/repository-access", headers=rutas["hc"],
                         json={"github_user": "colab-dev"})
    assert r.status_code == 403


def test_pedido_y_respuesta(http_client, rutas):
    pid = rutas["auto"].id
    http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={})
    r = http_client.post(f"{API}/study/plans/{pid}/repository-access", headers=rutas["hc"],
                         json={"github_user": "@colab-dev", "note": "Para el módulo 2"})
    assert r.status_code == 201, r.text
    pedido = r.json()
    assert (pedido["github_user"], pedido["status"]) == ("colab-dev", "pendiente")

    dos = http_client.post(f"{API}/study/plans/{pid}/repository-access", headers=rutas["hc"],
                           json={"github_user": "colab-dev"})
    assert dos.status_code == 409

    # El colaborador ve el suyo; no puede responderlo.
    assert [p["id"] for p in http_client.get(f"{API}/study/repository-access", headers=rutas["hc"]).json()] == [pedido["id"]]
    assert http_client.put(f"{API}/study/repository-access/{pedido['id']}", headers=rutas["hc"],
                           json={"status": "concedido"}).status_code == 403
    # Otra organización: 404.
    assert http_client.put(f"{API}/study/repository-access/{pedido['id']}", headers=rutas["hx"],
                           json={"status": "concedido"}).status_code == 404

    ok = http_client.put(f"{API}/study/repository-access/{pedido['id']}", headers=rutas["h"],
                         json={"status": "concedido"})
    assert ok.status_code == 200 and ok.json()["status"] == "concedido"
    assert http_client.put(f"{API}/study/repository-access/{pedido['id']}", headers=rutas["h"],
                           json={"status": "rechazado"}).status_code == 409


def test_usuario_de_github_invalido(http_client, rutas):
    pid = rutas["auto"].id
    http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={})
    r = http_client.post(f"{API}/study/plans/{pid}/repository-access", headers=rutas["hc"],
                         json={"github_user": "no válido; rm -rf"})
    assert r.status_code == 422


def test_ruta_sin_repositorio_no_admite_pedidos(http_client, rutas):
    pid = rutas["ccna"].id
    http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={})
    r = http_client.post(f"{API}/study/plans/{pid}/repository-access", headers=rutas["hc"],
                         json={"github_user": "colab-dev"})
    assert r.status_code == 422


def test_el_cliente_solo_ve_lo_asignado(http_client, rutas):
    assert http_client.get(f"{API}/study/plans", headers=rutas["hk"]).json() == []
    assert http_client.get(f"{API}/study/plans/{rutas['cli'].id}", headers=rutas["hk"]).status_code == 404

    r = http_client.post(f"{API}/study/plans/{rutas['cli'].id}/assign", headers=rutas["h"],
                         json={"user_id": rutas["cliente"].id})
    assert r.status_code == 201, r.text
    assert [p["slug"] for p in http_client.get(f"{API}/study/plans", headers=rutas["hk"]).json()] == ["ruta-cliente"]
    assert len(http_client.get(f"{API}/study/me", headers=rutas["hk"]).json()) == 1


def test_el_cliente_no_se_inscribe_solo(http_client, rutas):
    r = http_client.post(f"{API}/study/plans/{rutas['auto'].id}/enroll", headers=rutas["hk"], json={})
    assert r.status_code == 404


def test_asignar_respeta_a_quien_va_dirigida(http_client, rutas):
    h = rutas["h"]
    assert http_client.post(f"{API}/study/plans/{rutas['ccna'].id}/assign", headers=h,
                            json={"user_id": rutas["cliente"].id}).status_code == 409
    assert http_client.post(f"{API}/study/plans/{rutas['cli'].id}/assign", headers=h,
                            json={"user_id": rutas["col"].id}).status_code == 409
    assert http_client.post(f"{API}/study/plans/{rutas['ccna'].id}/assign", headers=h,
                            json={"user_id": rutas["col"].id}).status_code == 201
    assert http_client.post(f"{API}/study/plans/{rutas['ccna'].id}/assign", headers=h,
                            json={"user_id": rutas["col"].id}).status_code == 409


def test_asignar_solo_admin_y_misma_organizacion(http_client, rutas):
    pid = rutas["ccna"].id
    assert http_client.post(f"{API}/study/plans/{pid}/assign", headers=rutas["hc"],
                            json={"user_id": rutas["col"].id}).status_code == 403
    assert http_client.post(f"{API}/study/plans/{pid}/assign", headers=rutas["hx"],
                            json={"user_id": rutas["col"].id}).status_code == 404


def test_el_colaborador_no_se_inscribe_en_ruta_de_clientes(http_client, rutas):
    r = http_client.post(f"{API}/study/plans/{rutas['cli'].id}/enroll", headers=rutas["hc"], json={})
    assert r.status_code == 409


def test_editar_ruta_valida_el_enlace(http_client, rutas):
    pid, h = rutas["ccna"].id, rutas["h"]
    assert http_client.patch(f"{API}/study/plans/{pid}", headers=h,
                             json={"repository_url": "javascript:alert(1)"}).status_code == 422
    assert http_client.patch(f"{API}/study/plans/{pid}", headers=h, json={"line": "nube"}).status_code == 422
    r = http_client.patch(f"{API}/study/plans/{pid}", headers=h,
                          json={"line": "cloud", "repository_url": "https://github.com/x/y"})
    assert r.status_code == 200, r.text
    assert (r.json()["line"], r.json()["repository_url"]) == ("cloud", "https://github.com/x/y")
    r = http_client.patch(f"{API}/study/plans/{pid}", headers=h, json={"line": "infra", "repository_url": None})
    assert (r.json()["line"], r.json()["repository_url"]) == ("infra", None)
    assert http_client.patch(f"{API}/study/plans/{pid}", headers=rutas["hc"], json={"line": "dev"}).status_code == 403
    assert http_client.patch(f"{API}/study/plans/{pid}", headers=rutas["hx"], json={"line": "dev"}).status_code == 404

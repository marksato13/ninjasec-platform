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
    assert http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={}).status_code == 201
    r = http_client.post(f"{API}/study/plans/{pid}/repository-access", headers=rutas["hc"],
                         json={"github_user": "no válido; rm -rf"})
    assert r.status_code == 422
    assert "github_user" in r.text


def test_ruta_sin_repositorio_no_admite_pedidos(http_client, rutas):
    pid = rutas["ccna"].id
    assert http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={}).status_code == 201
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
    # El rol cliente no está en la inscripción por cuenta propia: la corta require_roles.
    r = http_client.post(f"{API}/study/plans/{rutas['auto'].id}/enroll", headers=rutas["hk"], json={})
    assert r.status_code == 403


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


def test_asignar_a_una_persona_de_otra_organizacion_es_404(db, http_client, rutas):
    otra = db.scalar(select(Organization).where(Organization.slug == "rutas-otra"))
    ajena = _usuario(db, otra, RoleCode.COLLABORATOR, "rutas-colab-ajeno@x.local")
    r = http_client.post(f"{API}/study/plans/{rutas['ccna'].id}/assign", headers=rutas["h"],
                         json={"user_id": ajena.id})
    assert r.status_code == 404
    assert db.scalar(select(StudyEnrollment).where(StudyEnrollment.user_id == ajena.id)) is None


def test_un_admin_limitado_no_asigna_fuera_de_sus_lineas(db, http_client):
    from app.db.models.business_line import BusinessLine, UserLine

    o = db.scalar(select(Organization).where(Organization.slug == "rutas-lim"))
    if o is None:
        o = Organization(name="Rutas Lim", slug="rutas-lim")
        db.add(o)
        db.commit()
    lineas = {}
    for code, fam in (("infra", "sec"), ("software", "dev")):
        bl = db.scalar(select(BusinessLine).where(BusinessLine.organization_id == o.id, BusinessLine.code == code))
        if bl is None:
            bl = BusinessLine(organization_id=o.id, code=code, name=code.title(), family=fam, is_active=True)
            db.add(bl)
            db.commit()
        lineas[code] = bl
    adm = _usuario(db, o, RoleCode.ADMIN, "rutas-lim-admin@x.local")
    suyo = _usuario(db, o, RoleCode.COLLABORATOR, "rutas-lim-suyo@x.local")
    otro = _usuario(db, o, RoleCode.COLLABORATOR, "rutas-lim-otro@x.local")
    for u, code in ((adm, "infra"), (suyo, "infra"), (otro, "software")):
        if db.get(UserLine, (u.id, lineas[code].id)) is None:
            db.add(UserLine(user_id=u.id, line_id=lineas[code].id))
    p = db.scalar(select(StudyPlan).where(StudyPlan.organization_id == o.id, StudyPlan.slug == "lim"))
    if p is None:
        p = StudyPlan(organization_id=o.id, slug="lim", name="Lim", area="Redes")
        db.add(p)
    db.commit()
    h = _auth(_token(http_client, adm.email))
    try:
        assert http_client.post(f"{API}/study/plans/{p.id}/assign", headers=h,
                                json={"user_id": otro.id}).status_code == 404
        assert db.scalar(select(StudyEnrollment).where(StudyEnrollment.user_id == otro.id)) is None
        assert http_client.post(f"{API}/study/plans/{p.id}/assign", headers=h,
                                json={"user_id": suyo.id}).status_code == 201
    finally:
        db.query(StudyEnrollment).filter(StudyEnrollment.plan_id == p.id).delete()
        db.commit()


@pytest.mark.parametrize("url", ["https://", "https:///x", "https://localhost", "http://github.com/x",
                                 "javascript:alert(1)", "https://github.com/a b"])
def test_enlaces_rechazados_en_ruta_y_modulo(http_client, rutas, url):
    assert http_client.patch(f"{API}/study/plans/{rutas['ccna'].id}", headers=rutas["h"],
                             json={"repository_url": url}).status_code == 422


def test_el_material_del_modulo_solo_para_inscritos(db, http_client, rutas):
    from app.db.models.study_plan import StudyModule

    m = db.scalar(select(StudyModule).where(StudyModule.plan_id == rutas["auto"].id))
    if m is None:
        m = StudyModule(plan_id=rutas["auto"].id, position=1, title="Git y GitHub")
        db.add(m)
        db.commit()
    r = http_client.patch(f"{API}/study/modules/{m.id}", headers=rutas["h"],
                          json={"resource_url": "https://docs.github.com/es/get-started"})
    assert r.status_code == 200, r.text
    assert http_client.patch(f"{API}/study/modules/{m.id}", headers=rutas["hx"],
                             json={"resource_url": None}).status_code == 404
    pid = rutas["auto"].id
    d = http_client.get(f"{API}/study/plans/{pid}", headers=rutas["hc"]).json()
    assert d["modules"][0]["resource_url"] is None
    http_client.post(f"{API}/study/plans/{pid}/enroll", headers=rutas["hc"], json={})
    d = http_client.get(f"{API}/study/plans/{pid}", headers=rutas["hc"]).json()
    assert d["modules"][0]["resource_url"] == "https://docs.github.com/es/get-started"


def test_la_migracion_anade_exactamente_estas_columnas():
    import importlib

    mod = importlib.import_module("app.db.migrations.versions.20261219_01_rutas_por_linea_y_repositorio")
    assert (mod.revision, mod.down_revision) == ("20261219_01", "20261218_01")

    class Lote:
        def __init__(self, tabla, anotadas):
            self.tabla, self.anotadas = tabla, anotadas

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def add_column(self, col):
            self.anotadas.setdefault(self.tabla, set()).add(col.name)

        def __getattr__(self, _):
            return lambda *a, **k: None

    class Op:
        def __init__(self):
            self.anotadas = {}

        def batch_alter_table(self, tabla):
            return Lote(tabla, self.anotadas)

        def create_table(self, nombre, *elementos, **_):
            self.anotadas[nombre] = {e.name for e in elementos if e.__class__.__name__ == "Column"}

        def __getattr__(self, _):
            return lambda *a, **k: None

    falso, original = Op(), mod.op
    mod.op = falso
    try:
        mod.upgrade()
    finally:
        mod.op = original
    from app.db.base import Base

    assert falso.anotadas["study_plans"] == {"line", "provider", "audience", "repository_url"}
    assert falso.anotadas["study_modules"] == {"resource_url"}
    assert falso.anotadas["study_repo_access_requests"] == set(
        Base.metadata.tables["study_repo_access_requests"].columns.keys())
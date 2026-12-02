"""`job_applications.organization_id` (#109): de dónde sale y que nadie ve las de otra."""

from __future__ import annotations

import importlib
from uuid import uuid4

import pytest
import sqlalchemy as sa

from app.db.models.application_assignment import ApplicationAssignment
from app.db.models.application_attachment import ApplicationAttachment
from app.db.models.business_line import BusinessLine
from app.db.models.enums import JobApplicationStatus, RoleCode
from app.db.models.job_application import JobApplication
from app.db.models.organization import Organization
from tests.conftest import API
from tests.work_orders_util import usuario

RUTA = f"{API}/job-applications"
MIGRACION = importlib.import_module("app.db.migrations.versions.20261216_01_postulaciones_con_organizacion")


@pytest.fixture
def dos(db, http_client, seed_data):
    """Dos organizaciones, cada una con su super_admin y una postulación sin línea."""
    x, salida = uuid4().hex[:8], []
    for n in (1, 2):
        org = Organization(name=f"Post {n} {x}", slug=f"post{n}-{x}")
        db.add(org)
        db.flush()
        u, h = usuario(db, http_client, org.id, RoleCode.SUPER_ADMIN)
        c, hc = usuario(db, http_client, org.id, RoleCode.COLLABORATOR)
        a = JobApplication(full_name=f"Postula {n} {x}", email=f"po{n}-{x}@example.com", organization_id=org.id,
                           status=JobApplicationStatus.OFFER)
        db.add(a)
        db.commit()
        salida.append({"org": org.id, "h": h, "u": u.id, "c": c.id, "hc": hc, "a": a.id})
    return salida


def test_cada_organizacion_ve_solo_las_suyas(http_client, dos):
    for mia, otra in (dos, dos[::-1]):
        ids = {r["id"] for r in http_client.get(f"{RUTA}/", headers=mia["h"]).json()}
        assert mia["a"] in ids and otra["a"] not in ids
        lista = http_client.get(f"{API}/business-lines/classification/applications", headers=mia["h"]).json()
        assert mia["a"] in {r["id"] for r in lista} and otra["a"] not in {r["id"] for r in lista}


def test_ninguna_ruta_abre_la_de_otra_organizacion(http_client, db, dos):
    mia, otra = dos
    adjunto = ApplicationAttachment(application_id=otra["a"], file_url="x", file_key="k", file_type="application/pdf",
                                    uploaded_by_user_id=otra["u"])
    db.add(adjunto)
    db.commit()
    base = f"{RUTA}/{otra['a']}"
    for metodo, url, extra in (
        ("get", base, {}), ("patch", base, {"json": {"status": "hired"}}),
        ("post", f"{base}/assign", {"json": {"reviewer_user_id": mia["c"]}}), ("get", f"{base}/assignments", {}),
        ("post", f"{base}/reviews", {"json": {"score": 1, "recommendation": "hold"}}), ("get", f"{base}/reviews", {}),
        ("post", f"{base}/notes", {"json": {"note": "x", "visibility": "internal"}}), ("get", f"{base}/notes", {}),
        ("post", f"{base}/attachments", {"json": {"file_url": "https://example.com/x", "file_type": "pdf"}}),
        ("post", f"{base}/attachments/upload", {"files": {"file": ("cv.pdf", b"%PDF-1.4 %%EOF", "application/pdf")}}),
        ("get", f"{base}/attachments", {}), ("get", f"{base}/attachments/{adjunto.id}/download", {}),
        ("get", f"{base}/timeline", {}),
    ):
        r = getattr(http_client, metodo)(url, headers=mia["h"], **extra)
        assert r.status_code == 404, (metodo, url, r.status_code, r.text)
    r = http_client.put(f"{API}/business-lines/classification/applications/{otra['a']}", json={"line_ids": []}, headers=mia["h"])
    assert r.status_code == 404
    db.expire_all()
    assert db.get(JobApplication, otra["a"]).status == JobApplicationStatus.OFFER


def test_una_asignacion_vieja_no_abre_la_de_otra_organizacion(http_client, db, dos):
    mia, otra = dos
    db.add(ApplicationAssignment(application_id=otra["a"], reviewer_user_id=mia["c"], assigned_by_user_id=otra["u"], role="reviewer"))
    db.commit()
    assert http_client.get(f"{RUTA}/{otra['a']}", headers=mia["hc"]).status_code == 404
    assert otra["a"] not in {r["id"] for r in http_client.get(f"{RUTA}/", headers=mia["hc"]).json()}
    lista = http_client.get(f"{RUTA}/", params={"reviewer_id": mia["c"]}, headers=mia["h"]).json()
    assert otra["a"] not in {r["id"] for r in lista}


def test_la_publica_es_de_la_organizacion_del_sitio(http_client, db, dos):
    r = http_client.post(f"{RUTA}/", json={"full_name": "Nueva", "email": f"n{uuid4().hex[:8]}@example.com",
                                           "organization_id": dos[1]["org"]})
    assert r.status_code in (201, 422), r.text
    if r.status_code == 201:
        org = db.scalar(sa.select(JobApplication.organization_id).where(JobApplication.id == r.json()["id"]))
        assert org == db.scalar(sa.select(sa.func.min(Organization.id)))


def test_la_linea_es_de_su_organizacion(db, dos):
    linea = BusinessLine(organization_id=dos[1]["org"], code=f"l-{uuid4().hex[:8]}", name="L", family="dev", is_active=True)
    db.add(linea)
    db.commit()
    db.get(JobApplication, dos[0]["a"]).line_id = linea.id
    with pytest.raises(ValueError, match="misma organización"):
        db.flush()
    db.rollback()


class _Op:
    def __init__(self, con):
        self.con, self.hechos, self.fk = con, [], None

    def get_bind(self):
        return self.con

    def add_column(self, tabla, col):
        self.con.execute(sa.text(f"ALTER TABLE {tabla} ADD COLUMN {col.name} INTEGER"))

    def create_foreign_key(self, *args):
        self.hechos.append("create_foreign_key")
        self.fk = args

    def __getattr__(self, nombre):
        return lambda *a, **k: self.hechos.append(nombre)


@pytest.fixture
def vieja(monkeypatch):
    motor = sa.create_engine("sqlite://")
    with motor.connect() as con:
        for s in (
            "CREATE TABLE organizations (id INTEGER)", "CREATE TABLE business_lines (id INTEGER, organization_id INTEGER)",
            "CREATE TABLE users (id INTEGER, organization_id INTEGER)",
            "CREATE TABLE job_applications (id INTEGER, line_id INTEGER)",
            "CREATE TABLE application_assignments (application_id INTEGER, reviewer_user_id INTEGER)",
            "CREATE TABLE collaborator_profiles (user_id INTEGER, source_application_id INTEGER)",
            "INSERT INTO organizations VALUES (1), (2)", "INSERT INTO business_lines VALUES (10, 1), (20, 2)",
            "INSERT INTO users VALUES (100, 1), (200, 2)", "INSERT INTO collaborator_profiles VALUES (100, NULL)",
        ):
            con.execute(sa.text(s))
        op = _Op(con)
        monkeypatch.setattr(MIGRACION, "op", op)
        yield con, op


def test_la_migracion_rellena_desde_cada_senal(vieja):
    con, op = vieja
    con.execute(sa.text("INSERT INTO job_applications VALUES (1, 10), (2, NULL), (3, NULL), (4, 20)"))
    con.execute(sa.text("INSERT INTO application_assignments VALUES (2, 200), (4, 200)"))
    con.execute(sa.text("INSERT INTO collaborator_profiles VALUES (100, 3)"))
    MIGRACION.upgrade()
    assert dict(con.execute(sa.text("SELECT id, organization_id FROM job_applications")).all()) == {1: 1, 2: 2, 3: 1, 4: 2}
    assert op.hechos == ["alter_column", "create_foreign_key", "create_index"]
    assert op.fk == ("fk_job_applications_organization_id_organizations", "job_applications", "organizations", ["organization_id"], ["id"])


def test_la_migracion_asigna_las_sueltas_si_solo_hay_una_organizacion(vieja):
    con, _ = vieja
    con.execute(sa.text("DELETE FROM organizations WHERE id = 2"))
    con.execute(sa.text("INSERT INTO job_applications VALUES (5, NULL)"))
    MIGRACION.upgrade()
    assert con.execute(sa.text("SELECT organization_id FROM job_applications")).scalar() == 1


@pytest.mark.parametrize("filas", [
    ("INSERT INTO job_applications VALUES (7, NULL)",),
    ("INSERT INTO job_applications VALUES (7, 10)", "INSERT INTO application_assignments VALUES (7, 200)"),
])
def test_la_migracion_se_detiene_sin_tocar_nada(vieja, filas):
    con, op = vieja
    for f in filas:
        con.execute(sa.text(f))
    with pytest.raises(RuntimeError, match=r"\[7\]"):
        MIGRACION.upgrade()
    assert op.hechos == []
    assert "organization_id" not in [c["name"] for c in sa.inspect(con).get_columns("job_applications")]

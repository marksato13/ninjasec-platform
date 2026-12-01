"""`devices.organization_id` (#108): de dónde sale y que ninguna vista la cruza."""

from __future__ import annotations

import importlib

import pytest
import sqlalchemy as sa

from app.db.models.device import Device
from tests.conftest import API
from tests.test_fuga_multitenant_equipos_hallazgos import _auth, ajena, propia  # noqa: F401

MIGRACION = importlib.import_module("app.db.migrations.versions.20261215_06_equipos_con_organizacion")


def test_se_toma_de_la_integracion_y_de_la_sede(db, ajena):  # noqa: F811
    assert ajena["equipo"].organization_id == ajena["org"].id
    por_sede = Device(hostname="solo-sede", site_id=ajena["sede"].id)
    db.add(por_sede)
    db.commit()
    assert por_sede.organization_id == ajena["org"].id


def test_un_equipo_sin_enlaces_nace_en_la_organizacion_de_quien_lo_crea(http_client, admin_token, db, seed_data):
    r = http_client.post(f"{API}/devices/", json={"hostname": "suelto-108"}, headers=_auth(admin_token))
    assert r.status_code in (200, 201), r.text
    ident = r.json()["id"]
    assert db.get(Device, ident).organization_id == seed_data["org"].id
    lista = http_client.get(f"{API}/devices/", headers=_auth(admin_token)).json()
    assert ident in [d["id"] for d in lista]


def test_quien_crea_no_elige_la_organizacion(http_client, admin_token, db, ajena, seed_data):  # noqa: F811
    r = http_client.post(f"{API}/devices/", json={"hostname": "elegida-108", "organization_id": ajena["org"].id},
                         headers=_auth(admin_token))
    assert r.status_code in (200, 201, 422)
    if r.status_code != 422:
        assert db.get(Device, r.json()["id"]).organization_id == seed_data["org"].id


def test_un_equipo_ajeno_colgado_de_una_sede_propia_no_se_ve(http_client, admin_token, db, propia, ajena):  # noqa: F811
    """Aunque un enlace quede mal, manda la organización del equipo."""
    intruso = Device(hostname="intruso-108", site_id=propia["sede"].id, organization_id=ajena["org"].id)
    db.add(intruso)
    db.commit()
    assert http_client.get(f"{API}/devices/{intruso.id}", headers=_auth(admin_token)).status_code == 404
    lista = http_client.get(f"{API}/devices/", headers=_auth(admin_token)).json()
    assert intruso.id not in [d["id"] for d in lista]
    r = http_client.patch(f"{API}/devices/{intruso.id}", json={"hostname": "x"}, headers=_auth(admin_token))
    assert r.status_code == 404


class _Op:
    """Lo mínimo de `alembic.op` que usa la migración, sobre SQLite."""

    def __init__(self, con):
        self.con, self.hechos = con, []

    def get_bind(self):
        return self.con

    def add_column(self, tabla, col):
        self.con.execute(sa.text(f"ALTER TABLE {tabla} ADD COLUMN {col.name} INTEGER"))

    def __getattr__(self, nombre):
        return lambda *a, **k: self.hechos.append(nombre)


@pytest.fixture
def vieja(monkeypatch):
    motor = sa.create_engine("sqlite://")
    with motor.connect() as con:
        for s in (
            "CREATE TABLE organizations (id INTEGER)", "CREATE TABLE clients (id INTEGER, organization_id INTEGER)",
            "CREATE TABLE client_sites (id INTEGER, client_id INTEGER)",
            "CREATE TABLE integrations (id INTEGER, organization_id INTEGER)",
            "CREATE TABLE devices (id INTEGER, integration_id INTEGER, site_id INTEGER)",
            "INSERT INTO organizations VALUES (1)", "INSERT INTO clients VALUES (10, 1), (20, 2)",
            "INSERT INTO client_sites VALUES (100, 10), (200, 20)", "INSERT INTO integrations VALUES (1000, 1), (2000, 2)",
        ):
            con.execute(sa.text(s))
        op = _Op(con)
        monkeypatch.setattr(MIGRACION, "op", op)
        yield con, op


def _org(con):
    return dict(con.execute(sa.text("SELECT id, organization_id FROM devices")).all())


def test_la_migracion_rellena_desde_los_enlaces(vieja):
    con, op = vieja
    con.execute(sa.text("INSERT INTO devices VALUES (1, 1000, NULL), (2, NULL, 200), (3, 2000, 200), (4, NULL, NULL)"))
    MIGRACION.upgrade()
    assert _org(con) == {1: 1, 2: 2, 3: 2, 4: 1}
    assert op.hechos == ["alter_column", "create_foreign_key", "create_index"]


def test_la_migracion_se_detiene_si_un_equipo_cruza_organizaciones(vieja):
    con, op = vieja
    con.execute(sa.text("INSERT INTO devices VALUES (7, 1000, 200)"))
    with pytest.raises(RuntimeError, match=r"\[7\]"):
        MIGRACION.upgrade()
    assert op.hechos == []


def test_la_migracion_no_adivina_si_hay_varias_organizaciones(vieja):
    con, op = vieja
    con.execute(sa.text("INSERT INTO organizations VALUES (2)"))
    con.execute(sa.text("INSERT INTO devices VALUES (8, NULL, NULL)"))
    with pytest.raises(RuntimeError, match=r"\[8\]"):
        MIGRACION.upgrade()
    assert op.hechos == []

"""Avance de etapas leído de GitHub. Sin red: `leer_repo` se sustituye.

Lo importante: qué hito es de qué etapa, que lo puesto a mano siga ganando, que sin la app
configurada no se toque nada y que solo un admin lo dispare.
"""

from __future__ import annotations

import pytest

from app.db.models.project_phase import ProjectPhase
from app.db.models.project_repository import ProjectRepository
from app.modules.projects import github_sync
from app.modules.projects.github_sync import Hito, conteos, repo_de
from tests.test_seguimiento import API, _auth, mundo, org, ver  # noqa: F401  (fixtures)


@pytest.fixture(autouse=True)
def limpio(db):
    yield
    db.query(ProjectPhase).delete()
    db.query(ProjectRepository).delete()
    db.commit()


def _repo(db, org, pid, url="https://github.com/acme/app"):
    db.add(ProjectRepository(organization_id=org.id, project_id=pid, name="app", url=url))
    db.commit()


def sync(http_client, headers, pid):
    return http_client.post(f"{API}/tracking/projects/{pid}/phases/sync-github", headers=headers)


@pytest.mark.parametrize("url,esperado", [
    ("https://github.com/marksato13/ninjasec-platform", ("marksato13", "ninjasec-platform")),
    ("https://github.com/acme/app.git", ("acme", "app")),
    ("https://github.com/acme/app/", ("acme", "app")),
    ("https://gitlab.com/acme/app", None),
    ("http://github.com/acme/app", None),
    ("https://github.com/acme/app/tree/main", None),
])
def test_solo_se_aceptan_repositorios_de_github(url, esperado):
    assert repo_de(url) == esperado


def test_el_manifiesto_dice_que_hito_es_de_que_etapa():
    hitos = [Hito("Sprint A", 1, 3), Hito("Diseño", 5, 5)]
    c = conteos({"etapas": {"implementacion": {"hito": "sprint a"}}}, hitos, {"planificacion": "Diseño"})
    assert c["implementacion"] == (3, 4)
    # Sin declararla en el manifiesto, la etapa se busca por su nombre, sin tildes ni mayúsculas.
    assert c["planificacion"] == (5, 10)


def test_sin_manifiesto_se_busca_por_nombre_o_clave():
    c = conteos(None, [Hito("DIAGNOSTICO", 0, 2), Hito("Otra cosa", 1, 1), Hito("Vacío", 0, 0)], {})
    assert c == {"diagnostico": (2, 2)}


def test_sincronizar_llena_el_porcentaje_desde_github(db, http_client, mundo, org, monkeypatch):
    pid, h = mundo["p_infra"], mundo["h"]
    _repo(db, org, pid)
    monkeypatch.setattr(github_sync, "leer_repo",
                        lambda o, r: ({"etapas": {"diagnostico": {"hito": "Levantamiento"}}},
                                      [Hito("Levantamiento", 1, 3)]))
    r = sync(http_client, h, pid)
    assert r.status_code == 200, r.text
    assert r.json()["repositories"] == [{"name": "app", "status": "ok", "milestones": 1, "manifest": True}]
    diag = next(f for f in ver(http_client, mundo["t_a"], pid).json()["phases"] if f["key"] == "diagnostico")
    assert (diag["percent"], diag["source"]) == (75, "repo")


def test_lo_puesto_a_mano_gana_a_github(db, http_client, mundo, org, monkeypatch):
    pid, h = mundo["p_infra"], mundo["h"]
    _repo(db, org, pid)
    http_client.put(f"{API}/tracking/projects/{pid}/phases", headers=h,
                    json=[{"key": "diagnostico", "label": "Diagnóstico", "percent": 20}])
    monkeypatch.setattr(github_sync, "leer_repo", lambda o, r: (None, [Hito("Diagnóstico", 0, 4)]))
    assert sync(http_client, h, pid).status_code == 200
    diag = next(f for f in ver(http_client, mundo["t_a"], pid).json()["phases"] if f["key"] == "diagnostico")
    assert (diag["percent"], diag["source"]) == (20, "manual")


def test_un_repo_sin_la_app_instalada_se_informa(db, http_client, mundo, org, monkeypatch):
    pid = mundo["p_infra"]
    _repo(db, org, pid)

    def sin_app(o, r):
        raise github_sync.NoInstalada

    monkeypatch.setattr(github_sync, "leer_repo", sin_app)
    r = sync(http_client, mundo["h"], pid)
    assert r.status_code == 200
    assert r.json()["repositories"][0]["status"] == "sin_app"
    assert db.query(ProjectPhase).count() == 0


def test_sin_la_app_configurada_responde_503(db, http_client, mundo, org, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "github_app_id", "")
    pid = mundo["p_infra"]
    _repo(db, org, pid)
    assert sync(http_client, mundo["h"], pid).status_code == 503


def test_sin_repositorio_de_github_no_hay_nada_que_leer(db, http_client, mundo, org):
    pid = mundo["p_infra"]
    _repo(db, org, pid, url="https://gitlab.com/acme/app")
    assert sync(http_client, mundo["h"], pid).status_code == 422


def test_solo_un_admin_sincroniza(db, http_client, mundo, org):
    pid = mundo["p_infra"]
    _repo(db, org, pid)
    assert sync(http_client, _auth(mundo["t_miembro"]), pid).status_code == 403
    assert sync(http_client, _auth(mundo["t_b"]), pid).status_code == 404

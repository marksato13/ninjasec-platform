"""Lectura automática de etapas en el Centro de mando, con GitHub simulado."""

import httpx
import pytest
from sqlalchemy import event

from app.db.models.project_phase import ProjectPhase
from app.modules.projects import github_sync
from app.modules.projects.github_sync import Hito
from tests.test_sincronizar_github import API, _repo, limpio, mundo, org, sync  # noqa: F401


def test_live_progress_matches_sync_without_writes(db, http_client, mundo, org, monkeypatch):
    pid, headers = mundo["p_dev"], mundo["h"]
    url = f"{API}/tracking/projects/{pid}"
    calls = []

    def read(owner, repo):
        calls.append(repo)
        if repo == "web":
            return None, [Hito("Desarrollo", 6, 2)]
        return {"etapas": {"implementacion": {"hito": "Sprint"}}}, [Hito("Sprint", 10, 3)]

    monkeypatch.setattr(github_sync, "leer_repo", read)
    _repo(db, org, pid, "https://gitlab.com/acme/app")
    assert http_client.get(url, headers=headers).json()["has_github_repository"] is False
    _repo(db, org, pid, "https://github.com/acme/web")
    _repo(db, org, pid)
    assert http_client.get(url, headers=headers).json()["has_github_repository"] is True
    assert not calls  # El sondeo normal del seguimiento no consulta GitHub.

    def only_reads(conn, cursor, statement, *args):
        assert statement.lstrip().upper().startswith("SELECT")

    event.listen(db.get_bind(), "before_cursor_execute", only_reads)
    try:
        live = http_client.get(f"{url}/phases/github", headers=headers)
        assert live.status_code == 200, live.text
        assert sorted(calls) == ["app", "web"]
        assert live.json()["github_phases"] == {"implementacion": {"closed": 5, "total": 21, "percent": 24}}
        assert db.query(ProjectPhase).filter_by(project_id=pid).count() == 0
    finally:
        event.remove(db.get_bind(), "before_cursor_execute", only_reads)

    saved = sync(http_client, headers, pid).json()
    assert saved["github_phases"] == live.json()["github_phases"]
    phase = next(item for item in saved["phases"] if item["key"] == "implementacion")
    assert phase["repo_percent"] == 24


@pytest.mark.parametrize("failure", ["sin_app", "error"])
def test_partial_read_does_not_publish_incomplete_counts(db, http_client, mundo, org, monkeypatch, failure):
    pid, headers = mundo["p_dev"], mundo["h"]
    url = f"{API}/tracking/projects/{pid}/phases"
    _repo(db, org, pid)
    monkeypatch.setattr(github_sync, "leer_repo", lambda *_: (None, [Hito("Desarrollo", 16, 5)]))
    saved = sync(http_client, headers, pid).json()["phases"]

    def read(owner, repo):
        if repo == "web":
            raise github_sync.NoInstalada if failure == "sin_app" else httpx.ReadTimeout("Sin respuesta")
        return None, [Hito("Desarrollo", 0, 6)]

    _repo(db, org, pid, "https://github.com/acme/web")
    monkeypatch.setattr(github_sync, "leer_repo", read)
    result = http_client.get(f"{url}/github", headers=headers).json()
    assert {repo["status"] for repo in result["repositories"]} == {"ok", failure}
    assert result["github_phases"] == {}
    assert http_client.get(url, headers=headers).json() == saved


def test_zero_and_missing_milestones_are_distinct(db, http_client, mundo, org, monkeypatch):
    pid = mundo["p_dev"]
    _repo(db, org, pid)
    monkeypatch.setattr(github_sync, "leer_repo", lambda *_: (None, [Hito("Desarrollo", 0, 0), Hito("Entrega", 3, 0)]))
    result = http_client.get(f"{API}/tracking/projects/{pid}/phases/github", headers=mundo["h"])
    assert result.json()["github_phases"] == {"transferencia": {"closed": 0, "total": 3, "percent": 0}}

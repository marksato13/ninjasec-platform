"""12-P-21. Solo el resumen sale del equipo, también con dos administradores de la misma línea."""
import pytest
from sqlalchemy import select

from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from tests.test_ideas_de_proyecto import API, URL, _crear, _ids, _org

pytestmark = pytest.mark.usefixtures("seed_data")


def test_restricted_conversion_and_access(db, http_client):
    c, e, other = http_client, _org(db), _org(db)
    me = e.h["sup"]
    admin = e.h["dev"]
    summary_path = f"{API}/projects/summaries/available"
    summary = "Evaluar una automatización con una prueba pequeña."
    idea = _crear(c, e, "sup", line_id=e.dev, problem="Detalle de uso interno", prompt="Solo equipo").json()
    convert = f"{URL}/{idea['id']}/convert"
    data = dict(project_type_id=e.tipo, service_id=e.servicio, admin_summary=summary,
                repository_url="https://github.com/demo/validacion.git")
    for bad in ["https://github.com/demo/..", "https://example.org/demo/validacion", "https://github.com/demo/a?q=1"]:
        assert c.post(convert, headers=me, json={**data, "repository_url": bad}).status_code == 422
    response = c.post(convert, headers=me, json=data)
    assert response.status_code == 201, response.text
    pid = response.json()["project_id"]
    assert c.post(convert, headers=me, json=data).status_code == 409
    url = f"{API}/projects/{pid}"
    tracking = f"{API}/tracking/projects/{pid}"
    view = c.get(tracking, headers=me).json()
    assert view["has_client"] is False
    assert view["can_manage_team"] is True
    assert c.get(url, headers=me).json()["description"] == "Detalle de uso interno"
    assert [r["url"] for r in c.get(f"{url}/repositories", headers=me).json()] == ["https://github.com/demo/validacion"]
    assert c.get(summary_path, headers=me).json() == []
    assert c.get(summary_path, headers=admin).json() == [{"name": idea["title"], "summary": summary}]
    assert c.get(summary_path, headers=e.h["sec"]).json() == []
    assert c.get(summary_path, headers=other.h["dev"]).json() == []
    assert c.get(summary_path, headers=e.h["colab"]).status_code == 403
    assert _ids(c, e, "dev") == []
    assert c.get(f"{API}/projects/", headers=admin).json() == []
    for route in (url, f"{url}/repositories", tracking, f"{tracking}/phases", f"{tracking}/phases/github"):
        assert c.get(route, headers=admin).status_code == 404, route
    assert c.put(url, headers=admin, json={"name": "Otro"}).status_code == 404
    assert c.get(f"{API}/project-members", headers=admin).json() == []
    assert c.get(url, headers=other.h["sup"]).status_code == 404
    assert c.get(url, headers=me).status_code == 200
    members = list(db.scalars(select(ProjectMember).where(ProjectMember.project_id == pid)))
    assert len(members) == 1 and db.get(User, members[0].user_id).full_name == "sup"
    uid = db.scalar(select(User.id).where(User.organization_id == e.org, User.full_name == "dev"))
    db.add(ProjectMember(user_id=uid, project_id=pid))
    db.commit()
    assert c.get(url, headers=admin).status_code == 200
    assert c.get(summary_path, headers=admin).json() == []
    assert c.put(url, headers=admin, json={"admin_summary": None}).status_code == 403
    assert c.put(url, headers=me, json={"admin_summary": None}).status_code == 200


def test_creator_keeps_access_and_legacy_conversion_still_works(db, http_client):
    e = _org(db)
    c = http_client
    for params in ({"admin_summary": ""}, {}):
        idea = _crear(c, e).json()
        result = c.post(f"{URL}/{idea['id']}/convert", headers=e.h["dev"],
                        json={**params, "service_id": e.servicio, "project_type_id": e.tipo})
        assert result.status_code == 201, result.text
        pid = result.json()["project_id"]
        assert c.get(f"{API}/projects/{pid}", headers=e.h["dev"]).status_code == 200
        assert idea["id"] in _ids(c, e, "dev")

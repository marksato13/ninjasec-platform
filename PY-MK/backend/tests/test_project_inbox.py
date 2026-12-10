from datetime import datetime, timedelta

from sqlalchemy import select

from app.db.models.project_task import ProjectTask
from tests.test_seguimiento import API, _auth, mundo, org  # noqa: F401


def test_buzon_respuesta_tarea_y_dos_clientes(db, http_client, mundo):
    a, b = _auth(mundo["t_a"]), _auth(mundo["t_b"])
    team, outsider = _auth(mundo["t_miembro"]), _auth(mundo["t_ajeno"])
    pa, pb = mundo["p_infra"], mundo["p_b"]
    inbox_a, inbox_b = [f"{API}/tracking/projects/{pid}/inbox" for pid in (pa, pb)]

    def post(url, headers, body, status):
        result = http_client.post(url, headers=headers, json=body)
        assert result.status_code == status, result.text
        return result.json()

    message = post(inbox_a, a, {"body": "Consulta de A"}, 201)
    assert message["from_team"] is False
    assert datetime.fromisoformat(message["created_at"]).utcoffset() == timedelta(0)
    other = post(inbox_b, b, {"body": "Consulta privada de B"}, 201)
    reply = post(inbox_a, team, {"body": "Respuesta del equipo"}, 201)
    assert reply["from_team"] is True
    assert http_client.get(inbox_b, headers=a).status_code == 404
    assert http_client.get(inbox_a, headers=b).status_code == 404
    assert http_client.get(inbox_a, headers=outsider).status_code == 404
    post(inbox_a, b, {"body": "No permitido"}, 404)
    post(inbox_a, a, {"body": "   "}, 422)
    post(f"{inbox_a}/{other['id']}/task", team, None, 404)
    action = f"{inbox_a}/{message['id']}/task"
    post(action, a, None, 403)
    task = post(action, team, None, 200)
    assert post(action, mundo["h"], None, 200) == task
    persisted = db.scalars(select(ProjectTask).where(ProjectTask.project_id == pa)).all()
    assert [(t.id, t.assigned_user_id, t.description) for t in persisted] == [
        (task["task_id"], mundo["miembro"].id, "Consulta de A")
    ]
    thread = http_client.get(inbox_a, headers=a).json()
    assert [m["body"] for m in thread] == ["Consulta de A", "Respuesta del equipo"]
    assert all(m["task_id"] is None for m in thread)
    assert http_client.get(inbox_a, headers=team).json()[0]["task_id"] == task["task_id"]
    assert http_client.get(inbox_b, headers=b).json() == [other]
    deletion = http_client.delete(f"{API}/projects/{pb}", headers=mundo["h"])
    assert deletion.status_code == 409
    assert "mensajes del buzón" in deletion.json()["detail"]
    assert http_client.get(inbox_a, headers=a, params={"before": reply["id"]}).json() == [message]

from datetime import timedelta

from sqlalchemy import select

from app.common.storage import storage
from app.core.time_utils import utcnow
from app.db.models.doc_type import DocType
from app.db.models.project_doc import ProjectDocVersion
from tests.test_seguimiento import API, _auth, mundo, org  # noqa: F401


def test_versions_restore_expiry_and_client_boundary(db, http_client, mundo, monkeypatch, tmp_path):
    c, admin = http_client, mundo["h"]
    customer, other = _auth(mundo["t_a"]), _auth(mundo["t_b"])
    monkeypatch.setattr(storage, "root", tmp_path)
    doc_type = DocType(name="Versiones de prueba")
    db.add(doc_type)
    db.flush()
    today = (utcnow() - timedelta(hours=5)).date()
    base = f"{API}/project-docs"
    created = c.post(base, headers=admin, json=dict(
        project_id=mundo["p_infra"], doc_type_id=doc_type.id, title="Acta piloto",
        summary="Inicial", visibility="client", status="active", expires_on=str(today),
    ))
    assert created.status_code == 201, created.text
    item = created.json()
    assert item["version"] == 1 and not item["expired"] and item["can_restore"]
    url = f"{base}/{item['id']}"
    versions = url + "/versions"
    decision = url + "/client-decision"
    restore = versions + "/2/restore"
    assert c.get(versions, headers=admin).json() == []
    assert c.put(url, headers=admin, json={"title": "Acta piloto"}).json()["version"] == 1
    for actor in [customer, other, _auth(mundo["t_miembro"])]:
        assert c.get(versions, headers=actor).status_code == 403
        assert c.post(restore, headers=actor, json={"expected_version": 1}).status_code == 403
    for version, content in [(1, b"original"), (2, b"nuevo")]:
        res = c.post(url + "/file", params={"expected_version": version}, headers=admin,
                     files={"file": ("datos.txt", content, "text/plain")})
        assert res.status_code == 200 and res.json()["version"] == version+1, res.text
        assert res.json()["client_decision"] is None
        if version == 1:
            assert c.post(decision, headers=customer, json=dict(decision="approved", expected_version=2)).status_code == 200
    assert c.post(decision, headers=customer, json=dict(decision="approved", expected_version=2)).status_code == 409
    assert c.get(url + "/download", headers=customer).content == b"nuevo"
    assert c.get(url + "/download", headers=other).status_code == 404
    assert c.put(url, headers=admin, json=dict(expected_version=2, title="Otro")).status_code == 409
    edit = c.put(url, headers=admin, json=dict(expected_version=3, expires_on=str(today-timedelta(days=1))))
    assert edit.json()["expired"] and edit.json()["version"] == 4
    assert c.post(decision, headers=customer, json=dict(decision="approved", expected_version=4)).status_code == 409
    assert c.post(restore, headers=admin, json={"expected_version": 3}).status_code == 409
    history = c.get(versions, headers=admin).json()
    assert [row["version"] for row in history] == [3, 2, 1]
    assert all("file_key" not in row for row in history)
    restored = c.post(restore, headers=admin, json={"expected_version": 4})
    assert restored.status_code == 200, restored.text
    result = restored.json()
    assert result["version"] == 5 and result["visibility"] == "internal" and result["status"] == "draft"
    assert not result["expired"] and not result["client_decision"]
    assert c.get(url + "/download", headers=customer).status_code == 404
    assert c.get(url + "/download", headers=admin).content == b"original"
    assert [v["version"] for v in c.get(versions, headers=admin).json()] == [4, 3, 2, 1]
    previous = db.scalar(select(ProjectDocVersion).where(ProjectDocVersion.document_id == item["id"],
                                                          ProjectDocVersion.version == 2))
    assert previous.file_name == "datos.txt"

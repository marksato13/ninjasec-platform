"""El admin de una línea ve y acepta sus postulaciones, y crea a su gente."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.models.application_note import ApplicationNote
from app.db.models.business_line import BusinessLine, ClientLine, UserLine
from app.db.models.enums import JobApplicationStatus, RoleCode, UserStatus
from app.db.models.job_application import JobApplication
from app.db.models.organization import Organization
from app.db.models.role import Role
from app.db.models.user import User
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
RUTA = f"{API}/job-applications"


@pytest.fixture
def e(db):
    x = uuid4().hex[:8]
    o, otra = (Organization(name=f"P{n} {x}", slug=f"p{n}-{x}") for n in (1, 2))
    db.add_all([o, otra])
    db.flush()
    sec, dev, ajena = (BusinessLine(organization_id=org.id, code=f"{n}-{x}", name=n, family=f, is_active=True)
                       for org, n, f in ((o, "sec", "sec"), (o, "dev", "dev"), (otra, "ajena", "dev")))
    db.add_all([sec, dev, ajena])
    db.flush()
    u, h = {}, {}
    for quien, rol, suyas in (("sup", RoleCode.SUPER_ADMIN, ()), ("sec", RoleCode.ADMIN, (sec,)), ("dev", RoleCode.ADMIN, (dev,)),
                              ("todo", RoleCode.ADMIN, (sec, dev)), ("nada", RoleCode.ADMIN, ()),
                              ("colab_sec", RoleCode.COLLABORATOR, (sec,)), ("colab_dev", RoleCode.COLLABORATOR, (dev,)),
                              ("client_dev", RoleCode.CLIENT, (dev,))):
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u[quien] = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name=quien, password_hash="x", is_active=True,
                        email=f"p-{uuid4().hex[:10]}@example.com", status=UserStatus.ACTIVE)
        db.add(u[quien])
        db.flush()
        db.add_all([UserLine(user_id=u[quien].id, line_id=z.id) for z in suyas])
        h[quien] = {"Authorization": f"Bearer {create_access_token(u[quien].email, extra={'role': rol.value})}"}
    apps = {n: JobApplication(full_name=f"postula {n}", email=f"{n}-{x}@example.com", line_id=z, status=JobApplicationStatus.OFFER,
                              organization_id=(otra if n == "ajena" else o).id)
            for n, z in (("sec", sec.id), ("dev", dev.id), ("sin", None), ("ajena", ajena.id))}
    db.add_all(apps.values())
    db.flush()
    db.add(ApplicationNote(application_id=apps["sec"].id, author_user_id=u["sup"].id, note="nota", visibility="internal"))
    db.commit()
    return SimpleNamespace(org=o.id, h=h, u={k: v.id for k, v in u.items()}, a={k: v.id for k, v in apps.items()},
                           sec=sec.id, dev=dev.id, ajena=ajena.id)


def _ve(c, e, quien):
    r = c.get(f"{RUTA}/", headers=e.h[quien])
    assert r.status_code == 200, r.text
    ids = {x["id"] for x in r.json()}
    assert e.a["ajena"] not in ids
    return {n for n, i in e.a.items() if i in ids}


def test_cada_admin_ve_las_de_sus_lineas(http_client, e):
    assert _ve(http_client, e, "sec") == {"sec"}
    assert _ve(http_client, e, "dev") == {"dev"}
    assert _ve(http_client, e, "nada") == set()
    assert _ve(http_client, e, "todo") == _ve(http_client, e, "sup") == {"sec", "dev", "sin"}


@pytest.mark.parametrize("cual", ["sec", "sin", "ajena"])
def test_lo_ajeno_responde_404(http_client, db, e, cual):
    i = e.a[cual]
    for metodo, resto, cuerpo in (("get", "", None), ("patch", "", {"status": "hired"}), ("get", "/notes", None),
                                  ("get", "/timeline", None), ("get", "/reviews", None), ("get", "/attachments", None),
                                  ("post", "/assign", {"reviewer_user_id": e.u["colab_dev"]})):
        extra = {"json": cuerpo} if cuerpo else {}
        r = getattr(http_client, metodo)(f"{RUTA}/{i}{resto}", headers=e.h["dev"], **extra)
        assert r.status_code == 404, (metodo, resto, r.status_code)
    # La sesión de la prueba es la de la petición: sigue filtrada.
    estado = db.scalar(select(JobApplication.status).where(JobApplication.id == i).execution_options(todas_las_lineas=True))
    assert estado == JobApplicationStatus.OFFER


@pytest.mark.parametrize(("quien", "cual", "lineas"), [
    ("dev", "dev", ["dev"]), ("sup", "sec", ["sec"]), ("todo", "sec", ["sec"]), ("sup", "sin", [])])
def test_al_aceptar_entra_en_la_linea(http_client, db, e, quien, cual, lineas):
    r = http_client.patch(f"{RUTA}/{e.a[cual]}", json={"status": "hired"}, headers=e.h[quien])
    assert r.status_code == 200, r.text
    correo = db.get(JobApplication, e.a[cual]).email
    uid = db.scalar(select(User.id).where(User.email == correo))
    assert uid is not None
    assert list(db.scalars(select(UserLine.line_id).where(UserLine.user_id == uid))) == [getattr(e, x) for x in lineas]


def test_el_contratado_lo_ve_quien_lo_acepto(http_client, e):
    assert http_client.patch(f"{RUTA}/{e.a['dev']}", json={"status": "hired"}, headers=e.h["dev"]).status_code == 200
    nombres = {x["full_name"] for x in http_client.get(f"{API}/users/", headers=e.h["dev"]).json()}
    assert "postula dev" in nombres
    assert "postula dev" not in {x["full_name"] for x in http_client.get(f"{API}/users/", headers=e.h["sec"]).json()}


def test_solo_asigna_revisores_que_ve(http_client, e):
    for revisor, codigo in (("colab_sec", 404), ("colab_dev", 201)):
        r = http_client.post(f"{RUTA}/{e.a['dev']}/assign", json={"reviewer_user_id": e.u[revisor]}, headers=e.h["dev"])
        assert r.status_code == codigo, r.text


def test_el_super_admin_las_clasifica(http_client, e):
    url = f"{API}/business-lines/classification/applications"
    lista = {x["id"]: x for x in http_client.get(url, headers=e.h["sup"]).json()}
    assert lista[e.a["sin"]]["line_ids"] == [] and lista[e.a["sec"]]["line_ids"] == [e.sec]
    assert e.a["ajena"] not in lista
    r = http_client.put(f"{url}/{e.a['sin']}", json={"line_ids": [e.dev]}, headers=e.h["sup"])
    assert r.status_code == 200 and r.json()["line_ids"] == [e.dev]
    assert _ve(http_client, e, "dev") == {"dev", "sin"}
    assert http_client.put(f"{url}/{e.a['ajena']}", json={"line_ids": [e.dev]}, headers=e.h["sup"]).status_code == 404
    assert http_client.put(f"{url}/{e.a['sin']}", json={"line_ids": [e.ajena]}, headers=e.h["sup"]).status_code == 404
    assert http_client.put(f"{url}/{e.a['dev']}", json={"line_ids": []}, headers=e.h["dev"]).status_code == 403


def test_la_publica_nace_sin_linea(http_client, db, e):
    r = http_client.post(f"{RUTA}/", json={"full_name": "Nueva", "email": f"n{uuid4().hex[:8]}@example.com", "line_id": e.dev})
    assert r.status_code == 201, r.text
    assert db.get(JobApplication, r.json()["id"]).line_id is None


def _alta(c, e, quien, rol):
    return c.post(f"{API}/users/", headers=e.h[quien], json={
        "organization_id": e.org, "role_code": rol, "full_name": "n", "password": "Clave-larga-1",
        "email": f"n{uuid4().hex[:8]}@example.com"})


def test_el_admin_de_linea_crea_a_su_gente(http_client, db, e):
    r = _alta(http_client, e, "dev", "collaborator")
    assert r.status_code == 201, r.text
    assert list(db.scalars(select(UserLine.line_id).where(UserLine.user_id == r.json()["id"]))) == [e.dev]
    assert _alta(http_client, e, "dev", "admin").status_code == 403
    r = http_client.post(f"{API}/clients/", headers=e.h["dev"], json={"organization_id": e.org, "company_name": "Nueva"})
    assert r.status_code == 201, r.text
    cliente = r.json()["id"]
    assert list(db.scalars(select(ClientLine.line_id).where(ClientLine.client_id == cliente))) == [e.dev]
    account = _alta(http_client, e, "dev", "client")
    assert account.status_code == 201, account.text
    uid = account.json()["id"]
    r = http_client.post(f"{API}/clients/{cliente}/access", headers=e.h["dev"], json={"user_id": uid})
    assert r.status_code == 201, r.text
    assert uid in {x["id"] for x in http_client.get(f"{API}/users/", headers=e.h["dev"]).json()}
    assert uid not in {x["id"] for x in http_client.get(f"{API}/users/", headers=e.h["sec"]).json()}


def test_sin_lineas_no_crea_cuentas(http_client, e):
    for rol in ("collaborator", "client"):
        assert _alta(http_client, e, "nada", rol).status_code == 403


@pytest.fixture
def notices(monkeypatch):
    calls = []

    def send(subject, body, destino=None):
        calls.append((subject, body, destino))
        return True

    monkeypatch.setattr("app.common.email.enviar_correo", send)
    return calls


def test_candidate_notice_is_explicit_and_only_uses_saved_address(http_client, db, e, notices):
    app_id = e.a["dev"]
    url = f"{RUTA}/{app_id}"
    address = db.get(JobApplication, app_id).email
    data = {"status": "interview", "expected_status": "offer", "notify_candidate": True,
            "email": "otra@example.com", "body": "texto privado"}
    result = http_client.patch(url, json=data, headers=e.h["dev"])
    assert result.status_code == 200
    assert result.json()["notification_status"] == "sent"
    assert len(notices) == 1
    subject, body, recipient = notices[0]
    assert recipient == address and "entrevista" in body.lower()
    assert "texto privado" not in body and "postula dev" not in subject
    duplicate = http_client.patch(url, json=data, headers=e.h["dev"])
    assert duplicate.json()["notification_status"] == "unchanged"
    assert len(notices) == 1
    timeline = http_client.get(url + "/timeline", headers=e.h["dev"]).json()
    events = [ev for ev in timeline if ev["event_type"] == "candidate_notification"]
    assert len(events) == 1
    assert "sent" in events[0]["payload_json"] and address not in str(events)
    assert http_client.patch(url, json={"status": "new"}, headers=e.h["dev"]).status_code == 200
    assert len(notices) == 1


@pytest.mark.parametrize("who,which,expected", [
    ("dev", "sec", 404), ("dev", "ajena", 404), ("sup", "ajena", 404), ("colab_dev", "dev", 403),
    ("client_dev", "dev", 403),
])
def test_candidate_notice_obeys_scope_and_role(http_client, e, notices, who, which, expected):
    url = f"{RUTA}/{e.a[which]}"
    if who == "colab_dev":
        assign = http_client.post(url + "/assign", headers=e.h["dev"], json={"reviewer_user_id": e.u[who]})
        assert assign.status_code == 201
    result = http_client.patch(url, headers=e.h[who], json={
        "status": "screening", "notify_candidate": True, "expected_status": "offer",
    })
    assert result.status_code == expected and not notices
    assert http_client.get(f"{RUTA}/{e.a['dev']}", headers=e.h["sup"]).json()["status"] == "offer"


@pytest.mark.parametrize("consent,previous,error", [
    ("true", "offer", 422), (True, "screening", 409), (True, None, 409),
])
def test_candidate_notice_rejects_implicit_or_stale_approval(http_client, e, notices, consent, previous, error):
    url = f"{RUTA}/{e.a['dev']}"
    data = {"status": "rejected", "notify_candidate": consent, "expected_status": previous}
    assert http_client.patch(url, json=data, headers=e.h["sup"]).status_code == error
    assert not notices
    assert http_client.get(url, headers=e.h["sup"]).json()["status"] == "offer"


@pytest.mark.parametrize("cause", ["unconfigured", "exception", "invalid_address"])
def test_candidate_notice_failure_preserves_status(http_client, db, e, monkeypatch, cause):
    sent = []

    def fail(*args, **kwargs):
        sent.append(1)
        if cause == "exception":
            raise OSError("detalle privado")
        return False

    monkeypatch.setattr("app.common.email.enviar_correo", fail)
    app_id = e.a["sec"]
    if cause == "invalid_address":
        db.get(JobApplication, app_id).email = "a@example.com, b@example.com"
        db.commit()
    url = f"{RUTA}/{app_id}"
    data = {"status": "on_hold", "notify_candidate": True, "expected_status": "offer"}
    response = http_client.patch(url, json=data, headers=e.h["sup"])
    assert response.status_code == 200
    assert response.json()["notification_status"] == "failed"
    assert http_client.get(url, headers=e.h["sup"]).json()["status"] == "on_hold"
    timeline = http_client.get(url + "/timeline", headers=e.h["sup"]).text
    assert "failed" in timeline and "detalle privado" not in timeline
    assert len(sent) == (0 if cause == "invalid_address" else 1)


def test_candidate_notice_never_runs_when_hiring_fails(http_client, db, e, notices):
    app_id = e.a["dev"]
    db.get(JobApplication, app_id).email = db.get(User, e.u["dev"]).email
    db.commit()
    result = http_client.patch(f"{RUTA}/{app_id}", json={
        "status": "hired", "expected_status": "offer", "notify_candidate": True,
    }, headers=e.h["sup"])
    assert result.status_code == 409 and not notices
    assert db.get(JobApplication, app_id).status == JobApplicationStatus.OFFER

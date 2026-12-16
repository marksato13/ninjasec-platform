"""13-P-06 · Datos sintéticos, correo interceptado y cuentas temporales."""

import secrets
from datetime import timedelta

import pytest

from app.core.security import verify_password
from app.core.time_utils import utcnow
from app.db.models.audit_log import AuditLog
from app.db.models.enums import RoleCode as Role
from app.db.models.password_link import AccountRecovery
from app.db.models.user import User
from app.modules.auth.services import recovery
from tests.conftest import API
from tests.test_enlace_contrasena import VIEJA, _escenario

pytestmark = pytest.mark.usefixtures("seed_data")
AUTH = f"{API}/auth"
SA, AD, CO, CL, PA = Role.SUPER_ADMIN, Role.ADMIN, Role.COLLABORATOR, Role.CLIENT, Role.PARTNER


@pytest.fixture
def people(db, monkeypatch):
    family = _escenario(db)
    for role, uid in family.u.items():
        address = f"test-{secrets.token_hex(8)}@example.org"
        family.c[role] = address
        db.get(User, uid).email = address
    db.commit()
    from app.core.security import create_access_token
    for role, address in family.c.items():
        token = create_access_token(address, extra={"role": role.value})
        family.h[role] = {"Authorization": f"Bearer {token}"}
    family.mail = []
    monkeypatch.setattr(recovery.settings, "recovery_origin", "https://portal.example.org")
    monkeypatch.setattr(recovery, "enviar_correo",
                        lambda subject, body, destino: family.mail.append((destino, body)) or True)
    return family


def issue(client, email):
    return client.post(f"{AUTH}/recovery/request", json={"email": email},
                       headers={"X-Forwarded-Host": "other.example.org"})


def codes(client, people, role, password=VIEJA):
    return client.post(f"{AUTH}/recovery/codes", headers=people.h[role], json={"current_password": password})


def redeem(client, email, code):
    return client.post(f"{AUTH}/recovery/code", json={
        "email": email, "code": code, "new_password": secrets.token_urlsafe(18),
    })


def change(client, token, password):
    return client.post(f"{AUTH}/password-link", json={"token": token, "new_password": password})


@pytest.mark.parametrize("role", list(Role))
def test_self_service_mail_for_every_profile(http_client, db, people, role):
    address = people.c[role]
    unknown = issue(http_client, "nobody@example.org")
    response = issue(http_client, address)
    assert response.status_code == unknown.status_code == 202
    assert response.json() == unknown.json()
    assert len(people.mail) == 1 and people.mail[0][0] == address
    body = people.mail[0][1]
    assert "https://portal.example.org/clave#" in body and "other.example.org" not in body
    value = body.split("#")[1].split()[0]
    assert db.query(AccountRecovery).filter_by(digest=value).count() == 0
    assert db.query(AccountRecovery).filter_by(user_id=people.u[role]).count() == 1
    assert http_client.get(f"{AUTH}/me", headers=people.h[role]).status_code == 200
    new = secrets.token_urlsafe(18)
    assert change(http_client, value, new).status_code == 200
    assert change(http_client, value, new).status_code == 400
    db.expire_all()
    assert verify_password(new, db.get(User, people.u[role]).password_hash)
    assert http_client.get(f"{AUTH}/me", headers=people.h[role]).status_code == 401
    assert len(people.mail) == 2 and value not in people.mail[-1][1]
    assert http_client.post(f"{AUTH}/login", json={"email": address, "password": new}).status_code == 200
    logs = db.query(AuditLog).filter_by(organization_id=people.org).all()
    assert {"user.recovery_requested", "user.recovery_sent", "user.recovery_email_used"} <= {a.action for a in logs}
    assert all(value not in str(a.metadata_json) for a in logs)


@pytest.mark.parametrize("role", list(Role))
def test_codes_are_private_rotatable_and_revoked_together(http_client, people, db, role):
    email = people.c[role]
    assert codes(http_client, people, role, secrets.token_hex()).status_code == 400
    response = codes(http_client, people, role)
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    previous = response.json()["codes"]
    assert len(set(previous)) == 5
    batch = codes(http_client, people, role).json()["codes"]
    assert redeem(http_client, email, previous[0]).status_code == 400
    assert redeem(http_client, "other@example.org", batch[0]).status_code == 400
    assert change(http_client, batch[0], secrets.token_hex()).status_code == 400
    assert redeem(http_client, email, batch[0].lower().replace("-", " ")).status_code == 200
    assert redeem(http_client, email, batch[0]).status_code == 400
    assert redeem(http_client, email, batch[1]).status_code == 400
    assert db.query(AccountRecovery).filter_by(user_id=people.u[role]).count() == 0
    assert http_client.get(f"{AUTH}/me", headers=people.h[role]).status_code == 401


def test_inactive_limits_and_expiration(http_client, db, people):
    address = people.c[CO]
    db.get(User, people.u[CO]).is_active = False
    db.commit()
    assert issue(http_client, address).json() == issue(http_client, "unknown@example.org").json()
    assert not people.mail
    address = people.c[SA]
    for _ in range(4):
        assert issue(http_client, address).status_code == 202
    assert len(people.mail) == 3
    expired = people.mail[0][1].split("#")[1].split()[0]
    db.query(AccountRecovery).filter_by(user_id=people.u[SA]).update({"expires_at": utcnow() - timedelta(seconds=1)})
    db.commit()
    assert change(http_client, expired, secrets.token_hex()).status_code == 400
    for _ in range(4):
        assert issue(http_client, address).status_code == 202
    assert issue(http_client, address).status_code == 429


@pytest.mark.parametrize(("actor", "target", "expected"), [
    (SA, SA, 403), (SA, AD, 200), (SA, PA, 200), (AD, SA, 403),
    (AD, AD, 403), (AD, PA, 403), (CO, CL, 403), (CL, AD, 403), (PA, AD, 403),
])
def test_admin_recovery_access(people, actor, target, expected, http_client):
    res = http_client.post(f"{API}/users/{people.u[target]}/recovery-email", headers=people.h[actor])
    assert res.status_code == expected
    assert "token" not in res.text and "/clave#" not in res.text
    assert [item[0] for item in people.mail] == ([people.c[target]] if expected == 200 else [])


def test_no_cross_tenant_or_leaks(http_client, people, db):
    other = _escenario(db)
    res = http_client.post(f"{API}/users/{other.u[CO]}/recovery-email", headers=people.h[SA])
    assert res.status_code == 404 and not people.mail
    short = secrets.token_hex(4)
    invalid = redeem(http_client, people.c[CL], short)
    assert invalid.status_code == 422 and short not in invalid.text


def test_failure_never_invalidates_admin_link(people, http_client, db, monkeypatch):
    response = http_client.post(f"{API}/users/{people.u[CO]}/password-link", headers=people.h[SA])
    assert response.status_code == 201
    old = response.json()["token"]
    monkeypatch.setattr(recovery, "enviar_correo", lambda *args, **kwargs: False)
    assert issue(http_client, people.c[CO]).status_code == 202
    assert not db.query(AccountRecovery).filter_by(user_id=people.u[CO]).count()
    assert change(http_client, old, secrets.token_hex()).status_code == 200


def test_disabling_revokes_every_method(people, http_client, db):
    batch = codes(http_client, people, CO).json()["codes"]
    issue(http_client, people.c[CO])
    old = people.mail[0][1].split("#")[1].split()[0]
    for active in (False, True):
        assert http_client.put(f"{API}/users/{people.u[CO]}", headers=people.h[SA],
                               json={"is_active": active}).status_code == 200
    assert change(http_client, old, secrets.token_hex()).status_code == 400
    assert redeem(http_client, people.c[CO], batch[1]).status_code == 400
    assert http_client.get(f"{AUTH}/me", headers=people.h[CO]).status_code == 401


@pytest.mark.parametrize("origin", ["", "http://portal.example.org", "https://wrong@example.org",
                                    "https://example.org/wrong", "https://example.org?value=1"])
def test_untrusted_origin_does_not_send(http_client, people, monkeypatch, origin):
    monkeypatch.setattr(recovery.settings, "recovery_origin", origin)
    assert issue(http_client, people.c[AD]).status_code == 202
    assert not people.mail


def test_registered_destination_only_and_admin_scope(people, http_client, db):
    from app.db.models.business_line import BusinessLine, UserLine

    lines = [BusinessLine(organization_id=people.org, code=label.lower(), name=label) for label in ("Uno", "Dos")]
    db.add_all(lines)
    db.flush()
    db.add_all([UserLine(user_id=people.u[role], line_id=lines[index].id)
                for role, index in ((AD, 0), (CO, 0), (CL, 1))])
    db.commit()

    def send(role):
        return http_client.post(f"{API}/users/{people.u[role]}/recovery-email",
                                headers=people.h[AD], json={"email": "different@example.org"})

    assert send(CL).status_code == 404
    assert send(CO).status_code == 200
    assert [dest for dest, _ in people.mail] == [people.c[CO]]
    assert http_client.post(f"{API}/users/{people.u[CO]}/password-link", headers=people.h[AD]).status_code == 403


def test_new_password_cancels_email_codes_and_admin_links(people, http_client):
    code = codes(http_client, people, CL).json()["codes"][0]
    manual = http_client.post(f"{API}/users/{people.u[CL]}/password-link", headers=people.h[SA]).json()["token"]
    issue(http_client, people.c[CL])
    value = people.mail[0][1].split("#")[1].split()[0]
    assert change(http_client, value, VIEJA).status_code == 400
    assert change(http_client, value, secrets.token_urlsafe(17)).status_code == 200
    assert change(http_client, manual, secrets.token_urlsafe(16)).status_code == 400
    assert redeem(http_client, people.c[CL], code).status_code == 400


def test_only_pending_email_does_not_block_removal(people, http_client, db):
    uid = people.u[CL]
    assert issue(http_client, people.c[CL]).status_code == 202
    assert db.query(AccountRecovery).filter_by(user_id=uid).count() == 1
    assert http_client.delete(f"{API}/users/{uid}", headers=people.h[SA]).status_code == 200
    assert db.query(AccountRecovery).filter_by(user_id=uid).count() == 0


def test_inactive_and_expired_codes_are_rejected(people, db, http_client):
    code = codes(http_client, people, CO).json()["codes"][0]
    db.query(AccountRecovery).filter_by(user_id=people.u[CO]).update(
        {"expires_at": utcnow() - timedelta(minutes=1)})
    db.commit()
    assert redeem(http_client, people.c[CO], code).status_code == 400
    db.get(User, people.u[CO]).is_active = False
    db.commit()
    assert codes(http_client, people, CO).status_code == 403


@pytest.mark.parametrize("implicit", [True, False])
def test_mail_checks_certificate_and_uses_only_recipient(implicit, monkeypatch):
    import ssl
    from unittest.mock import patch

    from app.common import email as mail

    monkeypatch.setattr(mail.settings, "smtp_host", "smtp.example.org")
    monkeypatch.setattr(mail.settings, "smtp_use_ssl", implicit)
    monkeypatch.setattr(mail.settings, "smtp_use_tls", not implicit)
    monkeypatch.setattr(mail.settings, "smtp_user", "")
    monkeypatch.setattr(mail.settings, "notify_email", "")
    with patch.object(mail.smtplib, "SMTP_SSL" if implicit else "SMTP") as transport:
        assert mail.enviar_correo("Prueba", "Mensaje", destino="persona@example.org")
        server = transport.return_value
        context = (transport if implicit else server.starttls).call_args.kwargs["context"]
        assert context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED
        assert server.send_message.call_args.args[0].get_all("To") == ["persona@example.org"]


def test_remove_automatic_profile_and_pending_link_before_first_login(people, http_client, db):
    from app.db.models.collaborator_profile import CollaboratorProfile

    address = f"alta-{secrets.token_hex(8)}@example.org"
    created = http_client.post(f"{API}/users/", headers=people.h[SA], json={
        "organization_id": people.org, "role_code": CO.value, "full_name": "Equipo de prueba",
        "email": address, "password": secrets.token_urlsafe(18),
    })
    assert created.status_code == 201
    uid = created.json()["id"]
    assert db.query(CollaboratorProfile).filter_by(user_id=uid).count() == 1
    assert issue(http_client, address).status_code == 202
    result = http_client.delete(f"{API}/users/{uid}", headers=people.h[SA])
    assert result.status_code == 200
    db.expire_all()
    assert db.get(User, uid) is None
    assert db.query(CollaboratorProfile).filter_by(user_id=uid).count() == 0
    assert db.query(AccountRecovery).filter_by(user_id=uid).count() == 0



def test_archiving_preserves_history_and_rejects_old_tokens_after_reuse(people, http_client, db):
    from app.db.models.project import Project
    from app.db.models.project_member import ProjectMember

    address, uid = people.c[CO], people.u[CO]
    h = people.h[SA]
    project = Project(organization_id=people.org, name="Historial sintético")
    db.add(project)
    db.flush()
    db.add(ProjectMember(project_id=project.id, user_id=uid))
    db.commit()
    session = http_client.post(f"{AUTH}/login", json={"email": address, "password": VIEJA})
    assert session.status_code == 200
    current = {"Authorization": "Bearer " + session.json()["access_token"]}
    assert issue(http_client, address).status_code == 202
    assert http_client.post(f"{API}/users/{uid}/archive", headers=people.h[AD]).status_code == 403
    assert http_client.post(f"{API}/users/{people.u[SA]}/archive", headers=h).status_code == 409
    assert http_client.delete(f"{API}/users/{uid}", headers=h).status_code == 409
    assert http_client.post(f"{API}/users/{uid}/archive", headers=h).status_code == 200
    assert http_client.put(f"{API}/users/{uid}", headers=h, json={"is_active": True}).status_code == 409

    db.expire_all()
    assert db.get(User, uid).archived_at is not None
    assert db.query(ProjectMember).filter_by(user_id=uid).count() == 1
    assert db.query(AccountRecovery).filter_by(user_id=uid).count() == 0
    assert uid not in [row["id"] for row in http_client.get(f"{API}/users/", headers=h).json()]
    new_password = secrets.token_urlsafe(18)
    new = http_client.post(f"{API}/users/", headers=h, json={
        "organization_id": people.org, "role_code": CO.value, "full_name": "Reemplazo",
        "email": address, "password": new_password,
    })
    assert new.status_code == 201 and new.json()["id"] != uid
    assert http_client.get(f"{AUTH}/me", headers=current).status_code == 401
    assert http_client.get(f"{AUTH}/me", headers=people.h[CO]).status_code == 401
    session = http_client.post(f"{AUTH}/login", json={"email": address, "password": new_password})
    assert session.status_code == 200
    new_session = {"Authorization": "Bearer " + session.json()["access_token"]}
    assert http_client.get(f"{AUTH}/me", headers=new_session).status_code == 200

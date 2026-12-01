"""Enlace de contraseña de un solo uso, cambio obligatorio y cierre de sesiones."""

from __future__ import annotations

from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import create_access_token, decode_access_token, hash_password, verify_password
from app.core.time_utils import utcnow
from app.db.models.audit_log import AuditLog
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.organization import Organization
from app.db.models.password_link import PasswordLink
from app.db.models.role import Role
from app.db.models.user import User
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
SA, AD, CO, CL = RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.COLLABORATOR, RoleCode.CLIENT
VIEJA, NUEVA = "Clave-vieja-1", "Clave-nueva-2"


def _escenario(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"P {x}", slug=f"p-{x}")
    db.add(o)
    db.flush()
    u, h, c = {}, {}, {}
    for rol in RoleCode:
        fila = db.query(Role).filter_by(code=rol.value).first()
        if fila is None:
            fila = Role(code=rol.value, name=rol.value)
            db.add(fila)
            db.flush()
        u[rol] = User(organization_id=o.id, role_id=fila.id, role_code=rol, full_name=rol.value, status=UserStatus.ACTIVE,
                      email=f"p-{uuid4().hex[:10]}@ninjasec.local", password_hash=hash_password(VIEJA), is_active=True)
        db.add(u[rol])
        db.flush()
        c[rol] = u[rol].email
        h[rol] = _cab(create_access_token(u[rol].email, extra={"role": rol.value}))
    db.commit()
    return SimpleNamespace(org=o.id, u={k: v.id for k, v in u.items()}, h=h, c=c)


def _cab(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def e(db):
    return _escenario(db)


def _crear(c, e, rol=AD, h=None):
    return c.post(f"{API}/users/{e.u[rol]}/password-link", headers=h or e.h[SA])


def _usar(c, token, clave=NUEVA):
    return c.post(f"{API}/auth/password-link", json={"token": token, "new_password": clave})


def _login(c, correo, clave):
    return c.post(f"{API}/auth/login", json={"email": correo, "password": clave})


# ------------------------------------------------------------------------ enlace


def test_enlace_de_un_solo_uso(db, http_client, e):
    r = _crear(http_client, e)
    assert r.status_code == 201 and r.headers["cache-control"] == "no-store"
    token = r.json()["token"]
    assert len(token) >= 40 and r.json()["expires_at"].endswith(("Z", "+00:00"))
    # La contraseña anterior vale hasta que se usa.
    assert _login(http_client, e.c[AD], VIEJA).status_code == 200
    r = _usar(http_client, token)
    assert r.status_code == 200 and "token" not in r.json()
    assert _login(http_client, e.c[AD], VIEJA).status_code == 401
    assert _login(http_client, e.c[AD], NUEVA).status_code == 200
    r = _usar(http_client, token, "Otra-clave-3")
    assert r.status_code == 400
    assert _login(http_client, e.c[AD], NUEVA).status_code == 200


def test_solo_se_guarda_el_hash(db, http_client, e):
    token = _crear(http_client, e).json()["token"]
    fila = db.scalar(select(PasswordLink).where(PasswordLink.user_id == e.u[AD]))
    assert len(fila.token_hash) == 64 and token not in fila.token_hash
    assert timedelta(hours=23) < fila.expires_at - utcnow() <= timedelta(hours=24)
    logs = db.scalars(select(AuditLog).where(AuditLog.organization_id == e.org)).all()
    assert [x.action for x in logs] == ["user.password_link_created"] and token not in str(logs[0].metadata_json)


def test_uno_nuevo_anula_el_anterior(http_client, e):
    viejo, nuevo = (_crear(http_client, e).json()["token"] for _ in range(2))
    assert _usar(http_client, viejo).status_code == 400
    assert _usar(http_client, nuevo).status_code == 200


def test_caducado(db, http_client, e):
    token = _crear(http_client, e).json()["token"]
    db.query(PasswordLink).filter_by(user_id=e.u[AD]).update({"expires_at": utcnow() - timedelta(seconds=1)})
    db.commit()
    assert _usar(http_client, token).status_code == 400
    assert _login(http_client, e.c[AD], VIEJA).status_code == 200


def test_cuenta_desactivada_despues(db, http_client, e):
    token = _crear(http_client, e).json()["token"]
    db.get(User, e.u[AD]).is_active = False
    db.commit()
    assert _usar(http_client, token).status_code == 400
    assert verify_password(VIEJA, db.get(User, e.u[AD]).password_hash)


def test_enlace_inventado_y_contrasena_corta(http_client, e):
    assert _usar(http_client, "x" * 43).status_code == 400
    token = _crear(http_client, e).json()["token"]
    assert _usar(http_client, token, "corta-1").status_code == 422
    assert _usar(http_client, token).status_code == 200  # el intento inválido no lo gastó


def test_limite_de_intentos(http_client):
    codigos = [_usar(http_client, "x" * 43).status_code for _ in range(21)]
    assert codigos == [400] * 20 + [429]


def test_quien_puede_crearlo(db, http_client, e):
    for rol in (AD, CO, CL):
        assert _crear(http_client, e, CO, e.h[rol]).status_code == 403
    assert http_client.post(f"{API}/users/{e.u[CO]}/password-link").status_code == 401
    assert _crear(http_client, e, SA).status_code == 422
    otro = _escenario(db)
    assert _crear(http_client, otro, AD, e.h[SA]).status_code == 404
    db.get(User, e.u[CO]).is_active = False
    db.commit()
    assert _crear(http_client, e, CO).status_code == 422
    assert db.query(PasswordLink).filter(PasswordLink.user_id.in_([*e.u.values(), *otro.u.values()])).count() == 0


def test_no_impide_borrar_a_la_persona(db, http_client, e):
    _crear(http_client, e, CO)
    assert http_client.delete(f"{API}/users/{e.u[CO]}", headers=e.h[SA]).status_code == 200
    assert db.query(PasswordLink).filter_by(user_id=e.u[CO]).count() == 0


# ---------------------------------------------------------------------- sesiones


def test_usar_el_enlace_cierra_sus_sesiones_y_no_las_de_otros(http_client, e):
    abierta = _cab(_login(http_client, e.c[AD], VIEJA).json()["access_token"])
    token = _crear(http_client, e).json()["token"]
    assert http_client.get(f"{API}/auth/me", headers=abierta).status_code == 200
    _usar(http_client, token)
    for h in (abierta, e.h[AD]):  # con versión y sin ella
        assert http_client.get(f"{API}/auth/me", headers=h).status_code == 401
    assert http_client.get(f"{API}/auth/me", headers=e.h[CO]).status_code == 200
    nueva = _cab(_login(http_client, e.c[AD], NUEVA).json()["access_token"])
    assert http_client.get(f"{API}/auth/me", headers=nueva).status_code == 200


def test_cambiarla_cierra_las_demas_y_sigue_en_esta(db, http_client, e):
    enlace = _crear(http_client, e).json()["token"]
    esta, otra = (_cab(_login(http_client, e.c[AD], VIEJA).json()["access_token"]) for _ in range(2))
    cuerpo = {"current_password": VIEJA, "new_password": NUEVA}
    r = http_client.post(f"{API}/auth/change-password", json=cuerpo, headers=esta)
    assert r.status_code == 200 and decode_access_token(r.json()["access_token"])["tv"] == 1
    assert http_client.get(f"{API}/auth/me", headers=otra).status_code == 401
    assert http_client.get(f"{API}/auth/me", headers=_cab(r.json()["access_token"])).status_code == 200
    assert _usar(http_client, enlace).status_code == 400  # el enlace pendiente también muere


def test_la_nueva_debe_ser_distinta(http_client, e):
    r = http_client.post(f"{API}/auth/change-password", json={"current_password": VIEJA, "new_password": VIEJA}, headers=e.h[AD])
    assert r.status_code == 400
    assert http_client.get(f"{API}/auth/me", headers=e.h[AD]).status_code == 200


# --------------------------------------------------------------------- temporal


def _alta(c, e, clave=VIEJA):
    correo = f"n{uuid4().hex[:8]}@ninjasec.local"
    r = c.post(f"{API}/users/", headers=e.h[SA], json={
        "organization_id": e.org, "role_code": "admin", "full_name": "n", "email": correo, "password": clave})
    return correo, r


def test_la_temporal_obliga_a_cambiarla(http_client, e):
    correo, r = _alta(http_client, e)
    assert r.status_code == 201
    h = _cab(_login(http_client, correo, VIEJA).json()["access_token"])
    assert http_client.get(f"{API}/auth/me", headers=h).json()["must_change_password"] is True
    for ruta in ("clients/", "navigation/me", "users/", "alerts/active"):
        r = http_client.get(f"{API}/{ruta}", headers=h)
        assert r.status_code == 403 and "temporal" in r.text, ruta
    r = http_client.patch(f"{API}/auth/profile", json={"full_name": "z"}, headers=h)
    assert r.status_code == 403
    r = http_client.post(f"{API}/auth/change-password", json={"current_password": VIEJA, "new_password": NUEVA}, headers=h)
    assert r.status_code == 200
    h = _cab(r.json()["access_token"])
    assert http_client.get(f"{API}/clients/", headers=h).status_code == 200
    assert http_client.get(f"{API}/auth/me", headers=h).json()["must_change_password"] is False


def test_el_enlace_tambien_quita_la_temporal(http_client, e):
    correo, r = _alta(http_client, e)
    token = http_client.post(f"{API}/users/{r.json()['id']}/password-link", headers=e.h[SA]).json()["token"]
    assert _usar(http_client, token).status_code == 200
    h = _cab(_login(http_client, correo, NUEVA).json()["access_token"])
    assert http_client.get(f"{API}/clients/", headers=h).status_code == 200


@pytest.mark.parametrize(("clave", "codigo"), [("1234567", 422), ("12345678", 201), ("x" * 128, 201), ("x" * 129, 422)])
def test_largo_al_crear(http_client, e, clave, codigo):
    assert _alta(http_client, e, clave)[1].status_code == codigo


def test_quien_ya_existia_no_queda_obligado(http_client, e):
    assert http_client.get(f"{API}/auth/me", headers=e.h[CO]).json()["must_change_password"] is False
    assert http_client.get(f"{API}/navigation/me", headers=e.h[CO]).status_code == 200


def test_el_websocket_no_admite_temporal_ni_sesion_cerrada(db, e, monkeypatch):
    import app.modules.alerts.routers.router as alertas
    from tests.conftest import TestingSession

    monkeypatch.setattr(alertas, "SessionLocal", TestingSession)
    token = create_access_token(e.c[AD], extra={"role": "admin"})
    assert alertas._resolve_ws_user(token).id == e.u[AD]
    u = db.get(User, e.u[AD])
    u.must_change_password = True
    db.commit()
    assert alertas._resolve_ws_user(token) is None
    u.must_change_password, u.token_version = False, 1
    db.commit()
    assert alertas._resolve_ws_user(token) is None

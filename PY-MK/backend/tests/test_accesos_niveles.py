"""Accesos por nivel, por línea y permisos finos (37-P): el servidor los hace cumplir."""

from __future__ import annotations

import json
from uuid import uuid4

import pytest

from app.common import accesos
from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode
from tests.conftest import API
from tests.test_modulos_por_persona import _escenario

pytestmark = pytest.mark.usefixtures("seed_data")
SA, AD, CO, CL = RoleCode.SUPER_ADMIN, RoleCode.ADMIN, RoleCode.COLLABORATOR, RoleCode.CLIENT


@pytest.fixture
def e(db):
    return _escenario(db)


def _niveles(c, e, rol, h=None, **cambio):
    return c.put(f"{API}/module-access/{e.u[rol]}/levels", json=cambio, headers=h or e.h[SA])


def _linea(db, e, *roles):
    x = BusinessLine(organization_id=e.org, code=f"l{uuid4().hex[:6]}", name=f"Línea {uuid4().hex[:4]}")
    db.add(x)
    db.flush()
    db.add_all([UserLine(user_id=e.u[r], line_id=x.id) for r in roles])
    db.commit()
    return x.id


def _escribe(c, e, rol):
    """Un alta vacía: con permiso de escritura falla la validación (422); sin él, 403."""
    return c.post(f"{API}/clients/", json={}, headers=e.h[rol]).status_code


def _ns(n):
    return (n.level, n.source)


# ----------------------------------------------------------------- cálculo puro


def test_orden_rol_familia_linea_persona():
    d = accesos.Datos({1: None, 2: None}, {1: {"clients": "read"}, 2: {"clients": "none"}})
    admin = "admin"
    # Una línea limita; con dos, gana la más generosa; sin políticas, el rol.
    assert _ns(accesos.calcular(admin, {2}, {}, d)["clients"]) == ("none", "line")
    assert _ns(accesos.calcular(admin, {1, 2}, {}, d)["clients"]) == ("read", "line")
    assert _ns(accesos.calcular(admin, set(), {}, d)["clients"]) == ("write", "role")
    # El ajuste personal gana a la línea, pero no pasa del techo del rol.
    assert _ns(accesos.calcular(admin, {2}, {"clients": "write"}, d)["clients"]) == ("write", "user")
    assert accesos.calcular("collaborator", set(), {"leads": "write"}, d)["leads"].level == "none"
    # Al super_admin y al cliente no se les calcula nada.
    assert set(n.level for n in accesos.calcular("super_admin", set(), {"clients": "none"}, d).values()) == {"write"}
    assert set(n.level for n in accesos.calcular("client", set(), {}, d).values()) == {"none"}


def test_otra_familia_sigue_mandando():
    d = accesos.Datos({1: "dev", 2: "sec"})
    n = accesos.calcular("admin", {1}, {"risks": "write"}, d)["risks"]
    assert (n.level, n.source) == ("none", "family")


# --------------------------------------------------------------------- niveles


def test_solo_lectura_deja_leer_y_no_escribir(http_client, e):
    assert _escribe(http_client, e, AD) == 422
    r = _niveles(http_client, e, AD, modules={"clients": "read"})
    assert r.status_code == 200, r.text
    assert r.json()["modules"]["clients"] == {"level": "read", "source": "user", "override": "read"}
    assert http_client.get(f"{API}/clients/{e.c}", headers=e.h[AD]).status_code == 200
    assert _escribe(http_client, e, AD) == 403
    # `null` devuelve a lo de su rol.
    assert _niveles(http_client, e, AD, modules={"clients": None}).json()["modules"]["clients"]["source"] == "role"
    assert _escribe(http_client, e, AD) == 422


def test_sin_acceso_cierra_tambien_la_lectura(http_client, e):
    _niveles(http_client, e, AD, modules={"clients": "none"})
    assert http_client.get(f"{API}/clients/{e.c}", headers=e.h[AD]).status_code == 403


def test_politica_de_linea_y_ajuste_personal(http_client, db, e):
    l1, l2 = _linea(db, e, AD), _linea(db, e)
    r = http_client.put(f"{API}/module-access/lines/{l1}", json={"policies": {"clients": "read"}}, headers=e.h[SA])
    assert r.status_code == 200, r.text
    assert r.json()["policies"] == {"clients": "read"}
    assert _escribe(http_client, e, AD) == 403
    # Con una segunda línea que no limita, gana la más generosa.
    db.add(UserLine(user_id=e.u[AD], line_id=l2))
    db.commit()
    assert _escribe(http_client, e, AD) == 422
    # Un ajuste personal gana a la línea.
    db.query(UserLine).filter_by(user_id=e.u[AD], line_id=l2).delete()
    db.commit()
    assert _escribe(http_client, e, AD) == 403
    _niveles(http_client, e, AD, modules={"clients": "write"})
    assert _escribe(http_client, e, AD) == 422
    # Quitar la política.
    r = http_client.put(f"{API}/module-access/lines/{l1}", json={"policies": {"clients": None}}, headers=e.h[SA])
    assert r.json()["policies"] == {}


def test_no_se_da_mas_de_lo_que_permite_el_rol(http_client, e):
    r = _niveles(http_client, e, CO, modules={"leads": "read"})
    assert r.status_code == 422
    assert _niveles(http_client, e, CO, modules={"leads": "none"}).status_code == 200
    assert _niveles(http_client, e, CO, modules={"nada": "read"}).status_code == 422
    assert _niveles(http_client, e, SA, modules={"clients": "read"}).status_code == 422
    assert _niveles(http_client, e, CL, modules={"clients": "read"}).status_code == 422


# ------------------------------------------------------------- permisos finos


def test_instructor_de_rutas(http_client, e):
    equipo = f"{API}/study/team"
    assert http_client.get(equipo, headers=e.h[CO]).status_code == 403
    assert http_client.get(equipo, headers=e.h[AD]).status_code == 200
    assert http_client.get(equipo, headers=e.h[SA]).status_code == 200
    r = _niveles(http_client, e, CO, capabilities={"training.instructor": True})
    assert r.json()["capabilities"]["training.instructor"] == {"granted": True, "source": "user", "override": True}
    assert http_client.get(equipo, headers=e.h[CO]).status_code == 200
    # Sin acceso al módulo, el permiso no vale.
    _niveles(http_client, e, CO, modules={"training": "none"})
    assert http_client.get(equipo, headers=e.h[CO]).status_code == 403
    # A un admin se le puede quitar.
    _niveles(http_client, e, AD, capabilities={"training.instructor": False})
    assert http_client.get(equipo, headers=e.h[AD]).status_code == 403
    assert _niveles(http_client, e, AD, capabilities={"no.existe": True}).status_code == 422


def test_el_cliente_nunca_es_instructor(http_client, e):
    assert _niveles(http_client, e, CL, capabilities={"training.instructor": True}).status_code == 422
    assert http_client.get(f"{API}/study/team", headers=e.h[CL]).status_code == 403


# ------------------------------------------------------------------ /me y matriz


def test_mi_acceso(http_client, e):
    _niveles(http_client, e, CO, modules={"clients": "read"}, capabilities={"training.instructor": True})
    r = http_client.get(f"{API}/module-access/me", headers=e.h[CO])
    assert r.status_code == 200, r.text
    yo = r.json()
    assert yo["role"] == "collaborator" and yo["modules"]["clients"] == "read"
    assert yo["menus"]["/dashboard/clients"] == "read"
    assert yo["capabilities"] == ["training.instructor"]
    sa = http_client.get(f"{API}/module-access/me", headers=e.h[SA]).json()
    assert set(sa["modules"].values()) == {"write"} and "training.instructor" in sa["capabilities"]
    assert http_client.get(f"{API}/module-access/me", headers=e.h[CL]).status_code == 403


def test_matriz_solo_super_admin_y_de_su_organizacion(http_client, db, e):
    otra = _escenario(db)
    _linea(db, e, AD)
    r = http_client.get(f"{API}/module-access/matrix", headers=e.h[SA])
    assert r.status_code == 200, r.text
    m = r.json()
    assert m["levels"] == ["none", "read", "write"]
    assert {u["user_id"] for u in m["users"]} == {e.u[AD], e.u[CO]}
    assert {x["code"] for x in m["capabilities"]} == {"training.instructor", "training.verify_certifications", "projects.view_budget", "projects.alliance_finances", "quotes.review", "reports.export"}
    assert all(x["group"] for x in m["modules"]) and len(m["lines"]) == 1
    assert http_client.get(f"{API}/module-access/matrix", headers=e.h[AD]).status_code == 403
    # Lo de otra organización no existe para él.
    assert _niveles(http_client, e, AD, h=otra.h[SA], modules={"clients": "read"}).status_code == 404
    linea = _linea(db, e)
    r = http_client.put(f"{API}/module-access/lines/{linea}", json={"policies": {"clients": "read"}}, headers=otra.h[SA])
    assert r.status_code == 404


def test_cada_cambio_queda_en_auditoria(http_client, db, e):
    _niveles(http_client, e, CO, modules={"clients": "read"}, capabilities={"training.instructor": True})
    log = db.query(AuditLog).filter_by(organization_id=e.org, action="user.access_updated").one()
    assert log.entity_id == str(e.u[CO]) and log.user_id == e.u[SA]
    assert '"clients"' in log.metadata_json and '"training.instructor"' in log.metadata_json
    # Repetir lo mismo no deja otra entrada.
    _niveles(http_client, e, CO, modules={"clients": "read"})
    assert db.query(AuditLog).filter_by(organization_id=e.org, action="user.access_updated").count() == 1
    linea = _linea(db, e)
    http_client.put(f"{API}/module-access/lines/{linea}", json={"policies": {"leads": "none"}}, headers=e.h[SA])
    assert db.query(AuditLog).filter_by(organization_id=e.org, action="line.access_updated").count() == 1


def test_la_ruta_antigua_no_pisa_los_niveles(http_client, e):
    _niveles(http_client, e, AD, modules={"clients": "read"})
    r = http_client.put(f"{API}/module-access/{e.u[AD]}", json={"blocked": ["leads"]}, headers=e.h[SA])
    assert r.status_code == 200 and r.json()["blocked"] == ["leads"]
    m = http_client.get(f"{API}/module-access/matrix", headers=e.h[SA]).json()
    fila = next(u for u in m["users"] if u["user_id"] == e.u[AD])
    assert fila["modules"]["clients"]["level"] == "read" and fila["modules"]["leads"]["level"] == "none"
    viejo = http_client.get(f"{API}/module-access", headers=e.h[SA]).json()
    assert next(u for u in viejo["users"] if u["user_id"] == e.u[AD])["blocked"] == ["leads"]


# ------------------------------------------------ hallazgos de la revisión (Kaito)


def test_recalcular_recomendaciones_exige_escritura(http_client, e):
    url = f"{API}/project-recommendations?project_id={e.p}"
    _niveles(http_client, e, AD, modules={"projects": "read"})
    assert http_client.get(url, headers=e.h[AD]).status_code == 200
    assert http_client.get(url + "&refresh=true", headers=e.h[AD]).status_code == 403
    _niveles(http_client, e, AD, modules={"projects": None})
    assert http_client.get(url + "&refresh=true", headers=e.h[AD]).status_code == 200


def test_sin_acceso_de_linea_cierra_lo_de_otra_familia(http_client, db, e):
    dev = BusinessLine(organization_id=e.org, code=f"d{uuid4().hex[:6]}", name="Dev", family="dev")
    sec = BusinessLine(organization_id=e.org, code=f"s{uuid4().hex[:6]}", name="Sec", family="sec")
    db.add_all([dev, sec])
    db.flush()
    db.add(UserLine(user_id=e.u[AD], line_id=dev.id))
    db.commit()
    # Fuera de su familia: leer sí (como hasta ahora), escribir no.
    assert http_client.get(f"{API}/risks/", headers=e.h[AD]).status_code == 200
    http_client.put(f"{API}/module-access/lines/{dev.id}", json={"policies": {"risks": "none"}}, headers=e.h[SA])
    r = http_client.get(f"{API}/risks/", headers=e.h[AD])
    assert r.status_code == 403 and r.json()["detail"] == "No tienes acceso a este módulo"


def test_la_linea_limita_lo_que_el_rol_abre_por_su_cuenta(http_client, db, e):
    # Postulaciones no es un módulo del colaborador, pero el rol abre alguna ruta suya.
    sin = http_client.get(f"{API}/job-applications/", headers=e.h[CO])
    assert sin.status_code == 200
    linea = _linea(db, e, CO)
    http_client.put(f"{API}/module-access/lines/{linea}", json={"policies": {"applications": "none"}}, headers=e.h[SA])
    r = http_client.get(f"{API}/job-applications/", headers=e.h[CO])
    assert r.status_code == 403 and r.json()["detail"] == "No tienes acceso a este módulo"


def test_una_sesion_sin_acceso_no_se_vuelve_anonima(http_client, e):
    _niveles(http_client, e, AD, modules={"leads": "none"})
    r = http_client.post(f"{API}/leads/", json={}, headers=e.h[AD])
    assert r.status_code == 403 and r.json()["detail"] == "No tienes acceso a este módulo"


@pytest.mark.parametrize("format_name", ["pdf", "xlsx"])
def test_retirar_y_restablecer_exportacion_consolidada(http_client, e, format_name):
    url = f"{API}/reports/consolidated-{format_name}?client_id={e.c}"
    assert http_client.get(url, headers=e.h[AD]).status_code == 200
    result = _niveles(http_client, e, AD, capabilities={"reports.export": False})
    assert result.status_code == 200, result.text
    assert http_client.get(url, headers=e.h[AD]).status_code == 403
    result = _niveles(http_client, e, AD, capabilities={"reports.export": None})
    assert result.status_code == 200, result.text
    assert http_client.get(url, headers=e.h[AD]).status_code == 200


def test_admin_delegado_valida_solo_carnalitos_y_requiere_escritura(http_client, db, e):
    from app.db.models.user_certification import UserCertification

    cert = UserCertification(user_id=e.u[CO], name="Certificación de prueba")
    own = UserCertification(user_id=e.u[AD], name="Certificación propia")
    db.add_all([cert, own])
    db.commit()
    assert _niveles(http_client, e, AD, capabilities={"training.verify_certifications": True}).status_code == 200
    url = f"{API}/user-certifications/{cert.id}/verify"
    assert http_client.post(url, json={"status": "approved"}, headers=e.h[AD]).status_code == 200
    assert http_client.post(f"{API}/user-certifications/{own.id}/verify",
                            json={"status": "approved"}, headers=e.h[AD]).status_code == 403
    assert _niveles(http_client, e, AD, modules={"training": "read"}).status_code == 200
    assert http_client.post(url, json={"status": "approved"}, headers=e.h[AD]).status_code == 403


def test_caducidad_devuelve_el_acceso_heredado_en_la_siguiente_peticion(http_client, e, monkeypatch):
    from datetime import date

    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date(2026, 12, 6))
    change = _niveles(http_client, e, AD, modules={"clients": "read"}, module_expirations={"clients": "2026-12-06"})
    assert change.status_code == 200, change.text
    assert _escribe(http_client, e, AD) == 403

    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date(2026, 12, 7))
    effective = http_client.get(f"{API}/module-access/me", headers=e.h[AD])
    assert effective.json()["modules"]["clients"] == "write"
    assert _escribe(http_client, e, AD) == 422


def test_no_se_fecha_un_ajuste_inexistente(http_client, e, monkeypatch):
    from datetime import date

    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date(2026, 12, 6))
    change = _niveles(http_client, e, AD, module_expirations={"clients": "2026-12-06"})
    assert change.status_code == 422, change.text


def test_matriz_devuelve_la_fecha_y_permite_quitarla(http_client, e, monkeypatch):
    from datetime import date

    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date(2026, 12, 6))
    change = _niveles(http_client, e, AD, modules={"clients": "read"}, module_expirations={"clients": "2026-12-06"})
    assert change.status_code == 200, change.text
    assert change.json()["module_expirations"] == {"clients": "2026-12-06"}
    monkeypatch.setattr(accesos, "access_date_in_lima", lambda: date(2026, 12, 7))
    matrix = http_client.get(f"{API}/module-access/matrix", headers=e.h[SA]).json()
    person = next(row for row in matrix["users"] if row["user_id"] == e.u[AD])
    assert person["modules"]["clients"]["level"] == "write"
    assert person["module_expirations"] == {"clients": "2026-12-06"}
    change = _niveles(http_client, e, AD, module_expirations={"clients": None})
    assert change.json()["module_expirations"] == {}
    assert _escribe(http_client, e, AD) == 403


@pytest.mark.parametrize("template,role,modules,capabilities", [
    ("instructor", CO, {"training": "write"}, {"training.instructor": True}),
    ("comercial", AD, {"leads": "write", "clients": "read", "quotes": "read"}, {}),
    ("auditor-junior", AD, {"reviews": "read"}, {}),
])
def test_plantillas_previsualizan_y_se_aplican_una_vez(http_client, db, e, template, role, modules, capabilities):
    url = f"{API}/module-access/{e.u[role]}/templates/{template}"
    count = lambda: db.query(AuditLog).filter_by(action="user.access_updated", organization_id=e.org).count()
    baseline = count()
    response = http_client.get(url, headers=e.h[SA])
    assert response.status_code == 200, response.text
    preview = response.json()
    assert {c["code"]: c["after"] for c in preview["changes"]} == modules | capabilities
    assert count() == baseline
    confirmation = {k: preview[k] for k in ("version", "revision")}
    response = http_client.put(url, json=confirmation, headers=e.h[SA])
    assert response.status_code == 200, response.text
    for code, value in modules.items():
        assert response.json()["modules"][code]["override"] == value
    for code, value in capabilities.items():
        assert response.json()["capabilities"][code]["override"] == value
    assert count() == baseline + 1
    event = db.query(AuditLog).filter_by(action="user.access_updated", organization_id=e.org).order_by(AuditLog.id.desc()).first()
    assert json.loads(event.metadata_json)["template"] == {"id": template, "version": 1}
    assert http_client.put(url, json=confirmation, headers=e.h[SA]).status_code == 409
    updated = http_client.get(url, headers=e.h[SA]).json()
    assert updated["changes"] == []
    assert http_client.put(url, json={k: updated[k] for k in confirmation}, headers=e.h[SA]).status_code == 200
    assert count() == baseline + 1


def test_plantilla_no_sobrescribe_un_cambio_posterior(http_client, e):
    url = f"{API}/module-access/{e.u[AD]}/templates/comercial"
    preview = http_client.get(url, headers=e.h[SA]).json()
    assert _niveles(http_client, e, AD, modules={"clients": "none"}).status_code == 200
    response = http_client.put(url, json={k: preview[k] for k in ("version", "revision")}, headers=e.h[SA])
    assert response.status_code == 409
    effective = http_client.get(f"{API}/module-access/me", headers=e.h[AD]).json()
    assert effective["modules"]["clients"] == "none"


def test_plantilla_exige_superadmin_y_preserva_ajustes_fechados(http_client, e):
    url = f"{API}/module-access/{e.u[AD]}/templates/comercial"
    assert http_client.get(url, headers=e.h[AD]).status_code == 403
    assert http_client.get(f"{API}/module-access/{e.u[CO]}/templates/comercial", headers=e.h[SA]).status_code == 422
    assert _niveles(http_client, e, AD, modules={"clients": "none"},
                    module_expirations={"clients": "2099-01-01"}).status_code == 200
    assert http_client.get(url, headers=e.h[SA]).status_code == 422


def test_plantilla_aisla_organizaciones_y_rechaza_sin_escrituras(http_client, db, e):
    foreign = _escenario(db)
    foreign_url = f"{API}/module-access/{foreign.u[AD]}/templates/instructor"
    assert http_client.get(foreign_url, headers=e.h[SA]).status_code == 404
    assert http_client.put(foreign_url, json={"version": 1, "revision": "0" * 64},
                           headers=e.h[SA]).status_code == 404
    url = f"{API}/module-access/{e.u[CO]}/templates/comercial"
    assert http_client.put(url, json={"version": 1, "revision": "0" * 64},
                           headers=e.h[SA]).status_code == 422
    events = db.query(AuditLog).filter_by(action="user.access_updated", organization_id=e.org)
    assert events.count() == 0

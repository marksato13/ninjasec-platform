"""Niveles: solo suma lo validado, lo sube una persona y cada quien ve lo suyo."""

from __future__ import annotations

from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.core.security import create_access_token
from app.core.time_utils import utcnow
from app.db.models.audit_log import AuditLog
from app.db.models.enums import CertificationStatus, ProjectTaskStatus, RoleCode, SkillStatus, UserStatus
from app.db.models.growth import LevelChange, TaskReview
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_task import ProjectTask
from app.db.models.role import Role
from app.db.models.skill import Skill
from app.db.models.study_plan import StudyEnrollment, StudyModule, StudyPlan, StudyProgress
from app.db.models.user import User
from app.db.models.user_certification import UserCertification
from app.db.models.user_skill import UserSkill
from tests.conftest import API

pytestmark = pytest.mark.usefixtures("seed_data")
G = f"{API}/growth"
COL, ADM, SUP, CLI = RoleCode.COLLABORATOR, RoleCode.ADMIN, RoleCode.SUPER_ADMIN, RoleCode.CLIENT


def _org(db):
    o = Organization(name=f"N {uuid4().hex[:8]}", slug=f"n-{uuid4().hex[:8]}")
    db.add(o)
    db.commit()
    return o.id


def _usuario(db, org, rol):
    fila = db.query(Role).filter_by(code=rol.value).first()
    if fila is None:
        fila = Role(code=rol.value, name=rol.value)
        db.add(fila)
        db.flush()
    u = User(organization_id=org, role_id=fila.id, role_code=rol, full_name=rol.value, password_hash="x",
             email=f"n-{uuid4().hex[:10]}@ninjasec.local", status=UserStatus.ACTIVE, is_active=True)
    db.add(u)
    db.commit()
    return u


def _h(u):
    return {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': u.role_code.value})}"}


def _escenario(db):
    org = _org(db)
    u = {r: _usuario(db, org, r) for r in RoleCode}
    p = Project(organization_id=org, name="Proyecto")
    db.add(p)
    db.commit()
    return SimpleNamespace(org=org, u=u, p=p.id, h={r: _h(x) for r, x in u.items()})


@pytest.fixture
def e(db):
    return _escenario(db)


def _tarea(db, e, quien=None, estado=ProjectTaskStatus.DONE):
    t = ProjectTask(organization_id=e.org, project_id=e.p, assigned_user_id=(quien or e.u[COL]).id, title="Tarea", status=estado)
    db.add(t)
    db.commit()
    return t.id


def _validadas(db, e, n, d=1, c=1):
    db.add_all([TaskReview(organization_id=e.org, user_id=e.u[COL].id, reviewer_id=e.u[ADM].id, title="T",
                           difficulty=d, quality=c) for _ in range(n)])
    db.commit()


def _skill(db, u, estado, skill=None):
    if skill is None:
        s = Skill(name=f"S {uuid4().hex}")
        db.add(s)
        db.flush()
        skill = s.id
    db.add(UserSkill(user_id=u.id, skill_id=skill, status=estado))
    db.commit()
    return skill


def _me(c, e):
    r = c.get(f"{G}/me", headers=e.h[COL])
    assert r.status_code == 200, r.text
    return r.json()


V = {"difficulty": 2, "quality": 3, "feedback": "Buen trabajo"}


def test_empieza_en_practicante(http_client, e):
    m = _me(http_client, e)
    assert m["level"]["nombre"] == "Practicante" and m["next_level"]["numero"] == 2
    assert m["points"] == 0 and not m["can_promote"] and not any(x["conseguido"] for x in m["achievements"])
    assert {r["code"]: r["meta"] for r in m["requirements"]} == {"puntos": 60, "tareas": 3}


def test_validar_suma_y_se_puede_deshacer(db, http_client, e):
    t = _tarea(db, e)
    assert _me(http_client, e)["points"] == 0  # hecha no es validada
    pend = http_client.get(f"{G}/pending-tasks", headers=e.h[ADM]).json()
    assert pend == [{"task_id": t, "title": "Tarea", "project_name": "Proyecto", "user_id": e.u[COL].id, "full_name": "collaborator"}]
    r = http_client.post(f"{G}/tasks/{t}/review", json=V, headers=e.h[ADM])
    assert r.status_code == 201 and r.json()["points"] == 30
    m = _me(http_client, e)
    assert (m["points"], m["tasks"]) == (30, 1) and m["reviews"][0]["feedback"] == "Buen trabajo"
    assert {x["code"] for x in m["achievements"] if x["conseguido"]} == {"primera-tarea"}
    assert http_client.get(f"{G}/pending-tasks", headers=e.h[ADM]).json() == []
    assert http_client.post(f"{G}/tasks/{t}/review", json=V, headers=e.h[ADM]).status_code == 409
    assert http_client.delete(f"{G}/reviews/{r.json()['id']}", headers=e.h[ADM]).status_code == 204
    assert _me(http_client, e)["points"] == 0
    acciones = [a for (a,) in db.query(AuditLog.action).filter_by(organization_id=e.org).order_by(AuditLog.id)]
    assert acciones == ["task.reviewed", "task.review_deleted"]


@pytest.mark.parametrize("estado", [ProjectTaskStatus.PENDING, ProjectTaskStatus.IN_PROGRESS])
def test_solo_tareas_hechas(db, http_client, e, estado):
    t = _tarea(db, e, estado=estado)
    assert http_client.get(f"{G}/pending-tasks", headers=e.h[ADM]).json() == []
    assert http_client.post(f"{G}/tasks/{t}/review", json=V, headers=e.h[ADM]).status_code == 409


def test_un_admin_no_puntua(db, http_client, e):
    t = _tarea(db, e, e.u[ADM])
    assert http_client.get(f"{G}/pending-tasks", headers=e.h[ADM]).json() == []
    assert http_client.post(f"{G}/tasks/{t}/review", json=V, headers=e.h[SUP]).status_code == 404
    assert [x["user_id"] for x in http_client.get(f"{G}/team", headers=e.h[ADM]).json()] == [e.u[COL].id]


@pytest.mark.parametrize("malo", [{"difficulty": 4}, {"quality": 0}, {"feedback": "  "}, {"points": 999}])
def test_datos_invalidos(db, http_client, e, malo):
    t = _tarea(db, e)
    assert http_client.post(f"{G}/tasks/{t}/review", json={**V, **malo}, headers=e.h[ADM]).status_code == 422


def test_solo_suma_lo_verificado(db, http_client, e):
    u = e.u[COL]
    s = _skill(db, u, SkillStatus.APPROVED)
    _skill(db, u, SkillStatus.APPROVED, s)  # repetida
    _skill(db, u, SkillStatus.PENDING)
    _skill(db, u, SkillStatus.REJECTED)
    ahora = utcnow()
    for estado, vence in ((CertificationStatus.APPROVED, None), (CertificationStatus.APPROVED, ahora + timedelta(days=9)),
                          (CertificationStatus.APPROVED, ahora - timedelta(days=1)), (CertificationStatus.PENDING, None)):
        db.add(UserCertification(user_id=u.id, name="C", status=estado, expires_at=vence))
    plan = StudyPlan(organization_id=e.org, name="P", slug=f"p-{uuid4().hex[:8]}", area="sec")
    db.add(plan)
    db.flush()
    mods = [StudyModule(plan_id=plan.id, position=i, title="M") for i in (1, 2)]
    ins = StudyEnrollment(organization_id=e.org, user_id=u.id, plan_id=plan.id)
    db.add_all([*mods, ins])
    db.flush()
    db.add_all([StudyProgress(enrollment_id=ins.id, module_id=mods[0].id, status="validated"),
                StudyProgress(enrollment_id=ins.id, module_id=mods[1].id, status="completed")])
    db.commit()
    m = _me(http_client, e)
    assert (m["skills"], m["certifications"], m["modules"], m["tasks"]) == (1, 2, 1, 0)
    assert m["points"] == 15 + 120 + 10
    # Otras pruebas cuentan todos los planes de la base.
    for x in (*db.query(StudyProgress).filter_by(enrollment_id=ins.id), ins, *mods, plan):
        db.delete(x)
        db.flush()
    db.commit()


def test_lo_sube_una_persona_y_de_uno_en_uno(db, http_client, e):
    url = f"{G}/team/{e.u[COL].id}/promote"
    _validadas(db, e, 2, 3, 3)  # 100 puntos, pero faltan tareas
    assert http_client.post(url, json={}, headers=e.h[ADM]).status_code == 409
    _validadas(db, e, 1)
    m = _me(http_client, e)
    assert m["can_promote"] and m["level"]["numero"] == 1  # cumplir no sube solo
    r = http_client.post(url, json={"note": "Constante"}, headers=e.h[ADM])
    assert r.status_code == 200 and r.json()["level"]["nombre"] == "Colaborador" and not r.json()["can_promote"]
    assert http_client.post(url, json={}, headers=e.h[ADM]).status_code == 409
    m = _me(http_client, e)
    assert [(c["level"], c["note"]) for c in m["history"]] == [(2, "Constante")]
    # Con puntos y tareas de sobra, sin habilidades no pasa.
    _validadas(db, e, 20, 3, 3)
    m = _me(http_client, e)
    assert [(q["code"], q["actual"] >= q["meta"]) for q in m["requirements"]] == [("puntos", True), ("tareas", True), ("skills", False)]
    assert http_client.post(url, json={}, headers=e.h[ADM]).status_code == 409
    for _ in range(2):
        _skill(db, e.u[COL], SkillStatus.APPROVED)
    assert http_client.post(url, json={}, headers=e.h[ADM]).json()["level"]["numero"] == 3


def test_el_ultimo_nivel_no_sube_mas(db, http_client, e):
    db.add(LevelChange(organization_id=e.org, user_id=e.u[COL].id, level=5, granted_by=e.u[SUP].id))
    db.commit()
    m = _me(http_client, e)
    assert m["next_level"] is None and m["requirements"] == [] and not m["can_promote"]
    assert http_client.post(f"{G}/team/{e.u[COL].id}/promote", json={}, headers=e.h[ADM]).status_code == 409


def test_corregir_es_del_super_admin_y_con_motivo(db, http_client, e):
    url = f"{G}/team/{e.u[COL].id}/level"
    assert http_client.put(url, json={"level": 3, "note": "Entra con experiencia"}, headers=e.h[ADM]).status_code == 403
    assert http_client.put(url, json={"level": 3}, headers=e.h[SUP]).status_code == 422
    assert http_client.put(url, json={"level": 6, "note": "Motivo"}, headers=e.h[SUP]).status_code == 422
    for n in (3, 2, 2):
        assert http_client.put(url, json={"level": n, "note": "Motivo"}, headers=e.h[SUP]).json()["level"]["numero"] == n
    assert [c["level"] for c in _me(http_client, e)["history"]] == [2, 3]  # repetir no duplica
    assert db.query(AuditLog).filter_by(organization_id=e.org, action="user.level_corrected").count() == 2


def test_deshacer_no_baja_el_nivel(db, http_client, e):
    _validadas(db, e, 3, 2, 2)
    http_client.post(f"{G}/team/{e.u[COL].id}/promote", json={}, headers=e.h[ADM])
    r = db.query(TaskReview).filter_by(organization_id=e.org).first()
    assert http_client.delete(f"{G}/reviews/{r.id}", headers=e.h[ADM]).status_code == 204
    m = _me(http_client, e)
    assert (m["level"]["numero"], m["tasks"]) == (2, 2)


def test_tarea_validada_queda_cerrada(db, http_client, e):
    t = _tarea(db, e)
    http_client.post(f"{G}/tasks/{t}/review", json=V, headers=e.h[ADM])
    url = f"{API}/project-tasks/{t}"
    otro = _usuario(db, e.org, COL)
    assert http_client.patch(f"{url}/status", json={"status": "pending"}, headers=e.h[COL]).status_code == 409
    assert http_client.put(url, json={"status": "in_progress"}, headers=e.h[ADM]).status_code == 409
    assert http_client.put(url, json={"assigned_user_id": otro.id}, headers=e.h[ADM]).status_code == 409
    # Corregir el texto o repetir lo mismo sí se puede.
    assert http_client.put(url, json={"title": "Mejor título", "status": "done", "assigned_user_id": e.u[COL].id},
                           headers=e.h[ADM]).status_code == 200
    # Borrar la tarea no borra lo aprendido.
    assert http_client.delete(url, headers=e.h[ADM]).status_code == 200
    assert _me(http_client, e)["points"] == 30


def test_permisos(db, http_client, e):
    t = _tarea(db, e)
    _validadas(db, e, 1)
    rev = db.query(TaskReview).filter_by(organization_id=e.org).first().id
    uid = e.u[COL].id
    admin = [("GET", "/team", None), ("GET", "/pending-tasks", None), ("POST", f"/tasks/{t}/review", V),
             ("DELETE", f"/reviews/{rev}", None), ("POST", f"/team/{uid}/promote", {}),
             ("PUT", f"/team/{uid}/level", {"level": 5, "note": "Motivo"})]
    for m, ruta, cuerpo in admin:
        for rol in (COL, CLI):
            assert http_client.request(m, G + ruta, json=cuerpo, headers=e.h[rol]).status_code == 403, (m, ruta, rol)
        assert http_client.request(m, G + ruta, json=cuerpo).status_code == 401
    for rol, codigo in ((COL, 200), (ADM, 200), (SUP, 200), (CLI, 403)):
        assert http_client.get(f"{G}/levels", headers=e.h[rol]).status_code == codigo
    for rol, codigo in ((COL, 200), (ADM, 403), (SUP, 403), (CLI, 403)):
        assert http_client.get(f"{G}/me", headers=e.h[rol]).status_code == codigo


def test_otra_organizacion_responde_404(db, http_client, e):
    o = _escenario(db)
    t = _tarea(db, o)
    sin_hacer = _tarea(db, o, estado=ProjectTaskStatus.PENDING)
    _validadas(db, o, 3, 3, 3)
    rev = db.query(TaskReview).filter_by(organization_id=o.org).first().id
    uid = o.u[COL].id
    for m, ruta, cuerpo in [("POST", f"/tasks/{t}/review", V), ("POST", f"/tasks/{sin_hacer}/review", V), ("DELETE", f"/reviews/{rev}", None),
                            ("POST", f"/team/{uid}/promote", {}), ("PUT", f"/team/{uid}/level", {"level": 5, "note": "Motivo"}),
                            ("POST", f"/team/{e.u[ADM].id}/promote", {})]:
        assert http_client.request(m, G + ruta, json=cuerpo, headers=e.h[SUP]).status_code == 404, ruta
    assert http_client.get(f"{G}/pending-tasks", headers=e.h[SUP]).json() == []
    assert [x["user_id"] for x in http_client.get(f"{G}/team", headers=e.h[SUP]).json()] == [e.u[COL].id]
    assert _me(http_client, e)["points"] == 0


def test_no_se_borra_a_quien_tiene_historial(db, http_client, e):
    _validadas(db, e, 1)
    assert http_client.delete(f"{API}/users/{e.u[COL].id}", headers=e.h[SUP]).status_code == 409

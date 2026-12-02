"""21-P-03: el directorio trae nombre y skills aprobadas, sin salir de la organización."""

from __future__ import annotations

from uuid import uuid4

from app.db.models.collaborator_profile import CollaboratorProfile
from app.db.models.enums import RoleCode, SkillStatus
from app.db.models.organization import Organization
from app.db.models.skill import Skill
from app.db.models.user_skill import UserSkill
from tests.conftest import API
from tests.work_orders_util import usuario

URL = f"{API}/collaborators/"


def _skill(db, nombre):
    s = Skill(name=f"{nombre}-{uuid4().hex[:6]}")
    db.add(s)
    db.flush()
    return s


def _persona(db, http_client, org_id, skills):
    u, _ = usuario(db, http_client, org_id, RoleCode.COLLABORATOR, activo=False)
    db.add(CollaboratorProfile(user_id=u.id))
    db.add_all(UserSkill(user_id=u.id, skill_id=s.id, status=estado) for s, estado in skills)
    db.commit()
    return u


def test_trae_nombre_y_solo_skills_aprobadas(db, http_client, seed_data, admin_token):
    python, react, sql = _skill(db, "python"), _skill(db, "react"), _skill(db, "sql")
    u = _persona(db, http_client, seed_data["org"].id, [
        (react, SkillStatus.APPROVED), (python, SkillStatus.APPROVED),
        (sql, SkillStatus.PENDING)])
    r = http_client.get(URL, headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200, r.text
    fila = next(x for x in r.json() if x["user_id"] == u.id)
    assert fila["full_name"] == u.full_name
    assert fila["approved_skills"] == sorted([python.name, react.name])


def test_un_colaborador_tambien_ve_las_skills_del_directorio(db, http_client, seed_data, collaborator_token):
    s = _skill(db, "go")
    u = _persona(db, http_client, seed_data["org"].id, [(s, SkillStatus.APPROVED)])
    r = http_client.get(URL, headers={"Authorization": f"Bearer {collaborator_token}"})
    assert r.status_code == 200, r.text
    assert next(x for x in r.json() if x["user_id"] == u.id)["approved_skills"] == [s.name]


def test_otra_organizacion_no_aparece(db, http_client, admin_token):
    otra = Organization(name=f"Otra {uuid4().hex[:6]}", slug=f"o-{uuid4().hex[:6]}")
    db.add(otra)
    db.flush()
    s = _skill(db, "rust")
    ajena = _persona(db, http_client, otra.id, [(s, SkillStatus.APPROVED)])
    r = http_client.get(URL, headers={"Authorization": f"Bearer {admin_token}"})
    assert all(x["user_id"] != ajena.id for x in r.json())
    assert all(s.name not in x["approved_skills"] for x in r.json())

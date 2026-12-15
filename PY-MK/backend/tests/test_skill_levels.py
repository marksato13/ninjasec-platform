"""21-P-06. Escala de dominio, compatibilidad y revalidación."""
from uuid import uuid4

import pytest

from app.db.models.enums import SkillStatus
from app.db.models.skill import Skill
from app.db.models.user_skill import UserSkill
from app.modules.certifications.schemas.certification import SkillEnMatriz
from tests.conftest import API
from tests.test_modulos_por_persona import AD, CO, SA, _escenario

pytestmark = pytest.mark.usefixtures("seed_data")
URL = f"{API}/skills/user-skills"


def _skill(db):
    item = Skill(name=f"Formación {uuid4().hex[:12]}", category="QA", is_active=True)
    db.add(item)
    db.flush()
    return item.id


@pytest.mark.parametrize("raw,canonical", [
    (" 1 ", "1"), ("Básico", "2"), ("intermedio", "3"), ("Avanzado", "4"),
    ("EXPERTO", "5"), ("Lo uso con ayuda", "2"), ("Lo enseño", "4"),
])
def test_escala_de_entrada_y_matriz(db, http_client, raw, canonical):
    e = _escenario(db)
    skill = _skill(db)
    db.commit()
    result = http_client.post(URL, headers=e.h[CO], json={"skill_id": skill, "level": raw})
    assert result.status_code == 201, result.text
    assert result.json()["level"] == canonical
    assert db.get(UserSkill, result.json()["id"]).level == canonical
    assert SkillEnMatriz(name="QA", level=raw).level == canonical


def test_rechaza_niveles_fuera_de_escala_y_conserva_ambiguos(db, http_client):
    e = _escenario(db)
    old = UserSkill(user_id=e.u[CO], skill_id=_skill(db), level="Senior",
                    status=SkillStatus.APPROVED, verified_by=e.u[SA])
    db.add(old)
    db.commit()
    path = f"{URL}/{old.id}"
    assert http_client.get(URL, headers=e.h[CO]).json()[0]["level"] == "Senior"
    for value in ("0", "6", "03", "3.0", "senior", " ", False, [], "Texto arbitrario"):
        assert http_client.put(path, headers=e.h[CO], json={"level": value}).status_code == 422
        result = http_client.post(URL, headers=e.h[CO], json={"skill_id": old.skill_id, "level": value})
        assert result.status_code == 422
    db.refresh(old)
    assert old.level == "Senior" and old.status == SkillStatus.APPROVED
    changed = http_client.put(path, headers=e.h[CO], json={"level": "4"})
    assert changed.status_code == 200
    assert changed.json()["status"] == "pending" and changed.json()["verified_by"] is None


def test_equivalencias_conservan_verificacion_y_el_rechazo_no_asciende(db, http_client):
    e, foreign = _escenario(db), _escenario(db)
    old = UserSkill(user_id=e.u[CO], skill_id=_skill(db), level="intermedio",
                    status=SkillStatus.APPROVED, verified_by=e.u[SA])
    db.add(old)
    db.commit()
    path = f"{URL}/{old.id}"
    assert http_client.put(path, headers=foreign.h[AD], json={"level": "4"}).status_code == 404
    assert http_client.get(URL, headers=e.h[CO]).json()[0]["level"] == "3"
    db.refresh(old)
    assert old.level == "intermedio"
    response = http_client.put(path, headers=e.h[CO], json={"level": "3"})
    assert response.json()["verified_by"] == e.u[SA]
    assert response.json()["status"] == "approved"
    db.refresh(old)
    assert old.level == "3"
    old.status = SkillStatus.REJECTED
    old.rejection_reason = "Falta evidencia"
    db.commit()
    result = http_client.put(path, headers=e.h[CO], json={"level": "1"})
    assert result.json()["status"] == "rejected"
    assert result.json()["rejection_reason"] == "Falta evidencia"

from pydantic import ValidationError
import pytest

from app.modules.skills.schemas.user_skill import UserSkillVerify


def test_aprobar_sin_motivo():
    """Aprobar una habilidad no exige motivo de rechazo."""
    skill = UserSkillVerify(status="approved")

    assert skill.rejection_reason is None


def test_rechazar_sin_motivo_falla():
    """Rechazar una habilidad sin motivo lanza ValidationError."""
    with pytest.raises(ValidationError):
        UserSkillVerify(status="rejected")


def test_rechazar_con_motivo_en_blanco_falla():
    """Un motivo de rechazo en blanco se considera ausente."""
    with pytest.raises(ValidationError):
        UserSkillVerify(status="rejected", rejection_reason="   ")


def test_el_motivo_se_recorta():
    """El motivo de rechazo se guarda sin espacios sobrantes."""
    skill = UserSkillVerify(status="rejected", rejection_reason="  falta evidencia  ")

    assert skill.rejection_reason == "falta evidencia"

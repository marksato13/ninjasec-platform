"""Límites de `LoginRequest`: la primera barrera antes de calcular el hash."""

import pytest
from pydantic import ValidationError

from app.modules.auth.schemas.auth import LoginRequest

CORREO = "a@b.pe"
CLAVE = "x" * 6


def _correo(largo: int) -> str:
    return "x" * (largo - 5) + "@b.pe"


@pytest.mark.parametrize("largo", [5, 180])
def test_correo_en_el_limite(largo):
    assert len(LoginRequest(email=_correo(largo), password=CLAVE).email) == largo


@pytest.mark.parametrize("correo", ["x" * 4, _correo(181), ""])
def test_correo_fuera_del_limite(correo):
    with pytest.raises(ValidationError):
        LoginRequest(email=correo, password=CLAVE)


@pytest.mark.parametrize("largo", [6, 128])
def test_clave_en_el_limite(largo):
    assert len(LoginRequest(email=CORREO, password="x" * largo).password) == largo


@pytest.mark.parametrize("largo", [0, 5, 129])
def test_clave_fuera_del_limite(largo):
    with pytest.raises(ValidationError):
        LoginRequest(email=CORREO, password="x" * largo)


@pytest.mark.parametrize("datos", [{}, {"email": CORREO}, {"password": CLAVE}])
def test_campos_ausentes(datos):
    with pytest.raises(ValidationError):
        LoginRequest(**datos)

"""21-P-06. Dominio de una habilidad. Es distinto del cargo de la persona."""
from __future__ import annotations

from typing import Annotated

from pydantic import AfterValidator

# Las etiquetas de puesto (Senior, Mid, etc.) no equivalen a una competencia verificada.
_ALIASES = {
    "lo conozco": "1", "inicial": "1",
    "lo uso con ayuda": "2", "básico": "2", "basico": "2",
    "lo uso solo": "3", "intermedio": "3",
    "lo enseño": "4", "avanzado": "4",
    "referente": "5", "experto": "5",
}
_LEVELS = frozenset("12345")


def display_level(value: str | None) -> str | None:
    """Conserva el histórico ambiguo hasta que el titular declare su nivel."""
    if value is None:
        return None
    key = value.strip().casefold()
    return key if key in _LEVELS else _ALIASES.get(key, value)


def _validate_level(value: str) -> str:
    normalized = display_level(value)
    if normalized not in _LEVELS:
        raise ValueError("Elige un nivel del 1 al 5")
    return normalized


SkillLevelInput = Annotated[str, AfterValidator(_validate_level)]
SkillLevelDisplay = Annotated[str, AfterValidator(display_level)]

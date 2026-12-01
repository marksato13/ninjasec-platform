"""Niveles del colaborador: cuánto vale cada cosa y qué pide cada nivel.

Solo suma lo que otra persona VALIDÓ. Declarar una habilidad o marcar una tarea
como hecha no da puntos. El nivel reconoce; no da permisos.
"""

from __future__ import annotations

from dataclasses import dataclass

# Tarea validada: según su dificultad, más un extra por calidad.
PUNTOS_DIFICULTAD = {1: 10, 2: 20, 3: 40}
PUNTOS_CALIDAD = {1: 0, 2: 5, 3: 10}
PUNTOS_MODULO = 10
PUNTOS_SKILL = 15
PUNTOS_CERTIFICACION = 60


def puntos_tarea(dificultad: int, calidad: int) -> int:
    return PUNTOS_DIFICULTAD[dificultad] + PUNTOS_CALIDAD[calidad]


@dataclass(frozen=True)
class Nivel:
    numero: int
    nombre: str
    descripcion: str
    puntos: int = 0
    tareas: int = 0
    skills: int = 0
    certificaciones: int = 0


NIVELES: tuple[Nivel, ...] = (
    Nivel(1, "Practicante", "Aprende con tareas guiadas."),
    Nivel(2, "Colaborador", "Entrega tareas básicas con poca ayuda.", 60, 3),
    Nivel(3, "Especialista", "Resuelve tareas intermedias en su área.", 200, 10, 2),
    Nivel(4, "Referente", "Asume tareas difíciles y orienta a otros.", 500, 25, 4, 1),
    Nivel(5, "Líder técnico", "Puede dirigir la parte técnica de un proyecto.", 1000, 50, 5, 2),
)
POR_NUMERO = {n.numero: n for n in NIVELES}
MAXIMO = NIVELES[-1].numero

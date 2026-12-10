"""Modelo ejecutable local de Alianzas con identidades y datos sintéticos."""

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Settlement:
    partner: str
    concept: str
    amount_minor: int
    currency: str = "PEN"


# Una afiliación al aliado no amplía el alcance asignado en otro proyecto.
ACCESS = {
    "A": {"wimiline": "WIMILINE", "qa": "Aliada QA", "finanzas": None},
    "B": {"wimiline": "WIMILINE", "finanzas": None},
}
DELIVERIES = {
    "A": (("Entrega compartida A", None), ("Anexo privado A", "WIMILINE")),
    "B": (("Entrega B", "WIMILINE"),),
}
OBLIGATIONS = {
    ("A", "a-construccion"): Settlement("WIMILINE", "Construcción A", 90_000),
    ("A", "a-dictamen"): Settlement("Aliada QA", "Dictamen A", 25_000),
    ("B", "b-entrega"): Settlement("WIMILINE", "Entrega B", 48_000),
}


def view(actor: str, project: str) -> dict:
    grants = ACCESS.get(project, {})
    if actor not in grants:
        raise PermissionError("Proyecto fuera de alcance")
    partner = grants[actor]
    finance = partner is None
    return {
        "project": project,
        "deliveries": [name for name, owner in DELIVERIES[project]
                       if finance or owner is None or owner == partner],
        "settlements": [asdict(item) for (scope, _), item in OBLIGATIONS.items()
                        if scope == project and (finance or item.partner == partner)],
    }


if __name__ == "__main__":
    from argparse import ArgumentParser
    from pathlib import Path

    from vista import render

    parser = ArgumentParser(description="Generar vista local de datos sintéticos")
    parser.add_argument("actor", choices=("wimiline", "qa", "finanzas", "externo"))
    parser.add_argument("project", choices=("A", "B"))
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        result = view(args.actor, args.project)
    except PermissionError as error:
        parser.exit(1, f"{error}\n")
    args.output.write_text(render(result), encoding="utf-8")

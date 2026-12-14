"""Genera el tablero a partir de las fichas activas. No necesita red ni paquetes."""
from __future__ import annotations

import argparse
import re
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent
START = "<!-- avance:inicio -->"
END = "<!-- avance:fin -->"
ITEM = re.compile(r"^\|\s*([~`* ]*)(\d{2})-P-(\d{2})([~`* ]*)\|")
PHASE = re.compile(r"^## (✅|🟡|⏳) P(\d+) [—–-] ")
GROUPS = (
    ("Operación y portal", 1, 22),
    ("Módulos por fases", 23, 32),
    ("Entrega y automatización", 33, 33),
    ("Líneas de negocio, órdenes y permisos", 34, 37),
)


@dataclass(frozen=True)
class Module:
    number: int
    filename: str
    title: str
    total: int
    remaining: tuple[str, ...]


def parse(number: int, text: str) -> dict[str, bool]:
    """Lee solo IDs titulares, nunca referencias cruzadas ni ejemplos de código."""
    states = {}
    fence = None
    for line in text.splitlines():
        if line.startswith(("```", "~~~")):
            if not fence or line.startswith(fence):
                fence = None if fence else line[:3]
            continue
        if fence:
            continue
        if 23 <= number <= 32:
            phase = PHASE.match(line)
            if not phase:
                if re.match(r"^##+ [^#]*?\bP\d+ +[—–-] ", line):
                    raise ValueError(f"Formato de fase no reconocido en {number:02}")
                continue
            key, done = "P" + phase[2], phase[1] == "✅"
        else:
            item = ITEM.match(line)
            if not item or int(item[2]) != number:
                continue
            key, done = item[3], "~~" in item[1]
            if done != ("~~" in item[4]):
                raise ValueError(f"Tachado incompleto en {number:02}-P-{key}")
        if key in states:
            raise ValueError(f"ID duplicado en {number:02} · {key}")
        states[key] = done
    if 23 <= number <= 32 and set(states) != {f"P{i}" for i in range(1, len(states) + 1)}:
        raise ValueError(f"Falta una fase en {number:02}")
    if not states:
        raise ValueError(f"Falta el inventario del módulo {number:02}")
    return states


def modules(root: Path) -> list[Module]:
    def files(directory):
        result = {}
        for path in (root / directory).glob("[0-9][0-9]-*.md"):
            number = int(path.name[:2])
            if number == 0:
                continue
            if number in result:
                raise ValueError(f"Dos fichas para {number:02} en {directory}")
            result[number] = path.name
        return result

    plans = files("PLANIFICACION")
    if plans != files("IMPLEMENTACION") or set(plans) != set(range(1, GROUPS[-1][2] + 1)):
        raise ValueError("Revisar pares de fichas, numeración y límites de los grupos")
    result = []
    for num, name in sorted(plans.items()):
        plan = (root / "PLANIFICACION" / name).read_text(encoding="utf-8-sig")
        title = next(line[2:] for line in plan.splitlines() if line.startswith("# "))
        title = re.sub(r"^(?:\d\d|Módulo)(?:\s*[.:·–—-]\s*|\s+)", "", title)
        title = re.sub(r"^\d\d · |^Planificación — Módulo ", "", title)
        title = title.removesuffix(" — contrato (37-P)").removesuffix(" — Ninja Tech")
        states = parse(num, (root / "IMPLEMENTACION" / name).read_text(encoding="utf-8-sig"))
        remaining = tuple(key for key, done in sorted(states.items()) if not done)
        result.append(Module(num, name, title, len(states), remaining))
    return result


def percent(value: int, total: int) -> str:
    return f"{value * 100 / total:.1f} %".replace(".", ",")


def counts(items: list[Module]) -> tuple[int, int]:
    return sum(i.total for i in items), sum(len(i.remaining) for i in items)


def render(items: list[Module]) -> str:
    total, pending = counts(items)
    lines = [
        START, "",
        f"**Falta el {percent(pending, total)}** · {pending} de {total} compromisos abiertos. "
        f"Hay {total - pending} cerrados ({percent(total - pending, total)}).", "",
        "| Bloque | Total | Cerrados | Abiertos | Falta |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for label, first, last in GROUPS:
        n, left = counts([i for i in items if first <= i.number <= last])
        code = f"{first:02}–{last:02}" if first != last else f"{first:02}"
        lines.append(f"| {code} · {label} | {n} | {n-left} | {left} | {percent(left,n)} |")
    lines.extend(["", "## Por módulo", "",
                  "El nombre abre el checklist y la última columna abre los requisitos. "
                  "La columna «Pendientes» abrevia los códigos del módulo. Por ejemplo, "
                  "`17` en el módulo 12 corresponde a `12-P-17` y `P1` en el 24 a `24-P1`.", "",
                  "| Módulo | Cerrados / total | Falta | Pendientes | Requisitos |",
                  "| --- | ---: | ---: | --- | --- |"])
    for row in items:
        size = len(row.remaining)
        codes = ", ".join(row.remaining) or "—"
        lines.append(f"| [{row.number:02} · {row.title}]({row.filename}) | "
                     f"{row.total-size}/{row.total} | {percent(size,row.total)} | {codes} | "
                     f"[Plan {row.number:02}](../PLANIFICACION/{row.filename}) |")
    lines.extend(["", END])
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Solo comprueba si el tablero está al día")
    args = parser.parse_args()
    target = ROOT / "IMPLEMENTACION/00-BACKLOG-GLOBAL.md"
    old = target.read_text(encoding="utf-8")
    if old.count(START) != 1 or old.count(END) != 1 or old.index(END) < old.index(START):
        raise SystemExit("Revisar los marcadores del tablero")
    data = modules(ROOT)
    fresh = old.split(START)[0] + render(data) + old.split(END)[1]
    if old != fresh:
        if args.check:
            raise SystemExit("Tablero desactualizado. Ejecuta python DOCUMENTOS/actualizar_avance.py")
        target.write_text(fresh, encoding="utf-8", newline="\n")
    total, pending = counts(data)
    print(f"MODULOS={len(data)} TOTAL={total} CERRADOS={total-pending} ABIERTOS={pending} FALTA={percent(pending,total)}")


if __name__ == "__main__":
    main()

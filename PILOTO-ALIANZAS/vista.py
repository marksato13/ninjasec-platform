"""Vista estática del piloto de Alianzas. Recibe datos ya autorizados."""

from html import escape


def _importe(minor: int, currency: str) -> str:
    whole, cents = divmod(abs(minor), 100)
    thousands = f"{whole:,}".replace(",", " ")
    sign = "−" if minor < 0 else ""
    return f"{escape(currency)} {sign}{thousands},{cents:02d}"


def render(data: dict) -> str:
    project = escape(data["project"])
    deliveries = "".join(f"<li>{escape(label)}</li>" for label in data["deliveries"])
    delivery_html = f"<ul>{deliveries}</ul>" if deliveries else "<p>Sin entregas vinculadas.</p>"

    rows = "".join(
        '<li><strong>' + escape(line["partner"]) + '</strong>'
        '<span>' + escape(line["concept"]) + '</span>'
        '<b class="amount">' + _importe(line["amount_minor"], line["currency"]) + '</b></li>'
        for line in data["settlements"]
    )
    settlement_html = f'<ul class="ledger">{rows}</ul>' if rows else "<p>Sin repartos calculados.</p>"

    return f"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Alianzas · {project}</title>
<style>
:root {{ color-scheme: light dark; font: 100%/1.55 system-ui, sans-serif;
  --bg: #f2f6fb; --text: #172334; --muted: #455770; --panel: #fff;
  --line: #c5d2e0; --accent: #00647b; }}
@media (prefers-color-scheme: dark) {{
  :root {{ --bg: #091423; --text: #e8eef8; --muted: #b9c9de; --panel: #102034;
    --line: #3d526b; --accent: #72dcef; }}
}}
* {{ box-sizing: border-box; }}
body {{ margin: 0; color: var(--text); background: var(--bg); }}
main {{ width: min(100% - 2rem, 62rem); margin: clamp(1rem, 6vw, 4rem) auto; }}
header {{ padding: 0 0 1.25rem; border-bottom: 2px solid var(--accent); }}
header p, section p {{ color: var(--muted); }}
h1, h2, p {{ margin: 0; }}
h1 {{ font-size: clamp(1.8rem, 5vw, 3rem); }}
h2 {{ font-size: 1.15rem; margin-bottom: .75rem; }}
main {{ overflow-wrap: anywhere; }}
.layout {{ display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: 1rem; margin-top: 1rem; }}
section {{ min-width: 0; padding: clamp(1rem, 3vw, 1.5rem); background: var(--panel);
  border: 1px solid var(--line); border-radius: .5rem; }}
ul {{ margin: 0; padding-inline-start: 1.25rem; }}
.ledger {{ padding: 0; list-style: none; }}
.ledger li {{ display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: .2rem .75rem; padding-block: .65rem; border-top: 1px solid var(--line); }}
.amount {{ font-variant-numeric: tabular-nums; text-align: end; }}
@media (max-width: 40rem) {{
  .layout, .ledger li {{ grid-template-columns: minmax(0, 1fr); }}
  .amount {{ text-align: start; }}
}}
</style>
</head>
<body>
<main>
<header>
<h1>Alianzas</h1>
<p>Proyecto: {project}</p>
</header>
<div class="layout">
<section aria-labelledby="entregas">
<h2 id="entregas">Entregas</h2>
{delivery_html}
</section>
<section aria-labelledby="reparto">
<h2 id="reparto">Reparto simulado</h2>
{settlement_html}
</section>
</div>
</main>
</body>
</html>"""

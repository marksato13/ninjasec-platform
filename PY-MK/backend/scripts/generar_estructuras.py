"""Exporta las carpetas obligatorias del catálogo de stacks."""

import json
from pathlib import Path
import sys


def render_catalog():
    """Devuelve el JSON del catálogo sin escribirlo en disco."""
    from app.plantillas.catalogo import STACKS

    data = {
        "version": 1,
        "templates": {
            template.code: [
                folder.path for folder in template.folders
                if folder.required and folder.path.endswith("/")
            ]
            for template in STACKS
        },
    }
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def main():
    backend = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(backend))
    target = backend.parent / "plantillas-repo" / "estructuras.json"
    target.write_text(render_catalog(), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()

"""Catálogo de fallas de NetDoctor, sin datos de demostración.

Se puede volver a ejecutar: solo crea los códigos que falten.

    PYTHONPATH=. python -m app.db.seed_catalogo_netdoctor
"""

from __future__ import annotations

from sqlalchemy import func, select

from app.db.models.netdoctor import NetdoctorIssue
from app.db.seed import seed_netdoctor_catalog
from app.db.session import SessionLocal

if __name__ == "__main__":  # pragma: no cover
    with SessionLocal() as sesion:
        seed_netdoctor_catalog(sesion)
        total = sesion.scalar(select(func.count()).select_from(NetdoctorIssue))
        print(f"Fallas en el catálogo de NetDoctor: {total}")

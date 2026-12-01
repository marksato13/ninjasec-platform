"""Catálogo inicial de líneas de negocio.

Solo es el punto de partida de una organización: después el super_admin crea,
renombra y apaga las suyas. `family` dice en qué modo del panel (Ninja Sec o
Ninja Dev) se agrupa; vacía significa que sirve a las dos.

Nacen encendidas las que corresponden a servicios que ya se ofrecen
(`app/db/seed_catalogo_servicios.py`). Las demás nacen apagadas.
"""

from __future__ import annotations

# (código, nombre, descripción, familia, encendida)
CATALOGO: tuple[tuple[str, str, str, str | None, bool], ...] = (
    ("sec", "Ninja Sec", "Ciberseguridad y vulnerabilidades.", "sec", True),
    ("audit", "Ninja Auditoría", "Auditorías, cumplimiento y brechas.", "sec", True),
    ("infra", "Ninja Infra", "Redes, firewalls, servidores y documentación.", "sec", True),
    ("cloud", "Ninja Cloud", "Diseño y seguridad en la nube.", "sec", True),
    ("dev", "Ninja Dev", "Sistemas a medida y APIs.", "dev", True),
    ("auto", "Ninja Automate", "Automatización e integraciones.", "dev", True),
    ("soc", "Ninja SOC", "Monitoreo de seguridad y respuesta a incidentes.", "sec", False),
    ("pentest", "Ninja Pentest", "Pruebas de intrusión autorizadas.", "sec", False),
    ("backup", "Ninja Backup", "Respaldo y recuperación ante desastres.", "sec", False),
    ("devops", "Ninja DevOps", "Integración, despliegue y observabilidad.", "dev", False),
    ("data", "Ninja Data", "Datos, analítica y tableros.", "dev", False),
    ("ai", "Ninja IA", "Aplicaciones con inteligencia artificial.", "dev", False),
    ("qa", "Ninja QA", "Pruebas y calidad de software.", "dev", False),
    ("design", "Ninja Design", "Diseño de interfaces y experiencia.", "dev", False),
    ("support", "Ninja Support", "Mesa de ayuda y soporte.", None, False),
    ("consulting", "Ninja Consulting", "Consultoría y gestión de TI.", None, False),
    ("academy", "Ninja Academy", "Capacitación.", None, False),
)

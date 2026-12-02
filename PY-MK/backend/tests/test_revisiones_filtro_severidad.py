"""`GET /security-reviews/?severity=` filtra en el servidor (02-P-04).

Antes la pagina pedia el detalle de cada revision para saber la severidad de
sus hallazgos: una llamada por revision. Ahora filtra la consulta del listado,
despues del recorte por organizacion y rol.
"""

from sqlalchemy.orm import Session

from app.db.models.enums import FindingSeverity, FindingStatus
from app.db.models.security_review import ReviewFinding
from tests.conftest import API
from tests.test_fuga_multitenant_equipos_hallazgos import _auth, ajena, propia  # noqa: F401


def _ids(http_client, token: str, severity: str) -> set[int]:
    r = http_client.get(f"{API}/security-reviews/?severity={severity}", headers=_auth(token))
    assert r.status_code == 200, r.text
    return {fila["id"] for fila in r.json()}


def test_filtra_por_severidad_de_sus_hallazgos(http_client, admin_token, propia, db: Session):
    revision = propia["revision"]  # tiene un hallazgo HIGH
    assert revision.id in _ids(http_client, admin_token, "high")
    assert revision.id not in _ids(http_client, admin_token, "critical")

    db.add(ReviewFinding(review_id=revision.id, severity=FindingSeverity.CRITICAL,
                         title="Nuevo", status=FindingStatus.OPEN))
    db.commit()
    assert revision.id in _ids(http_client, admin_token, "critical")


def test_el_filtro_no_muestra_revisiones_de_otra_organizacion(http_client, admin_token, ajena, propia):
    ids = _ids(http_client, admin_token, "high")
    assert ajena["revision"].id not in ids
    assert propia["revision"].id in ids


def test_una_severidad_invalida_devuelve_422(http_client, admin_token):
    r = http_client.get(f"{API}/security-reviews/?severity=gravisima", headers=_auth(admin_token))
    assert r.status_code == 422

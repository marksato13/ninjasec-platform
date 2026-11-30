"""#153: todas las rutas de formación exigen sesión, también las que se añadan."""

import re

from app.main import app
from app.modules.study.router import router
from tests.conftest import API


def test_todas_las_rutas_piden_sesion(http_client):
    rutas = [(m, r.path) for r in router.routes for m in r.methods]
    assert len(rutas) >= 9
    for metodo, ruta in rutas:
        url = API + re.sub(r"{[^}]+}", "1", ruta)
        assert http_client.request(metodo, url, json={}).status_code == 401, (metodo, ruta)


def test_estan_publicadas():
    publicadas = set(app.openapi()["paths"])
    assert {API + r.path for r in router.routes} <= publicadas

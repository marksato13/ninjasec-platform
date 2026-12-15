"""La foto del perfil tiene que sobrevivir a una recarga.

El avatar se guardaba bien en `users.avatar_url`, y `POST /auth/avatar/dibujado`
devolvia el valor nuevo, asi que la pantalla parecia funcionar. Pero
`get_current_user` construia el `CurrentUser` campo a campo y se dejaba
`avatar_url` fuera, y `build_login_response` tampoco lo incluia: en cuanto la
persona recargaba, el frontend recibia un usuario sin foto y volvia a pintar
sus iniciales. Ninguna de las 1645 pruebas miraba esto.
"""
from tests.conftest import API


def _dibujo(http_client, token: str, variante: int):
    return http_client.post(
        f"{API}/auth/avatar/dibujado",
        json={"variante": variante},
        headers={"Authorization": f"Bearer {token}"},
    )


def test_el_dibujo_elegido_viaja_en_me(http_client, admin_token):
    """Es el camino que se rompia: elegir, recargar, seguir viendolo."""
    assert _dibujo(http_client, admin_token, 3).status_code == 200

    res = http_client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {admin_token}"})
    assert res.status_code == 200
    assert res.json()["avatar_url"] == "gen:3"


def _login(http_client):
    return http_client.post(f"{API}/auth/login", json={
        "email": "test-admin@ninjasec.local",
        "password": "testpassword123",
    })


def test_el_login_devuelve_la_foto_ya_guardada(http_client, admin_token):
    """Quien ya tiene avatar lo ve desde el primer pintado de la cabecera."""
    assert _dibujo(http_client, admin_token, 1).status_code == 200

    res = _login(http_client)
    assert res.status_code == 200
    assert res.json()["user"]["avatar_url"] == "gen:1"


def test_sin_foto_el_login_no_manda_la_clave(http_client, admin_token):
    """Se omite en vez de mandarla a null, y no es un detalle de estilo.

    El `user` del login declara `str | int`. Admitir None ahi haria anulables
    todos sus campos a la vez, `name` y `email` incluidos, y el contrato
    OpenAPI lo rechaza por eso mismo. El frontend lee `?? null`, que trata la
    clave ausente igual que un null.
    """
    assert http_client.delete(
        f"{API}/auth/avatar", headers={"Authorization": f"Bearer {admin_token}"},
    ).status_code == 200

    res = _login(http_client)
    assert res.status_code == 200
    assert "avatar_url" not in res.json()["user"]
    # Los demas campos siguen ahi y con su tipo de siempre.
    assert isinstance(res.json()["user"]["email"], str)


def test_quitarla_devuelve_a_las_iniciales(http_client, admin_token):
    cabeceras = {"Authorization": f"Bearer {admin_token}"}
    assert _dibujo(http_client, admin_token, 2).status_code == 200

    res = http_client.delete(f"{API}/auth/avatar", headers=cabeceras)
    assert res.status_code == 200

    # Sin foto, el campo viaja igual pero vacio: el frontend decide pintar
    # iniciales por el valor, no por la ausencia de la clave.
    me = http_client.get(f"{API}/auth/me", headers=cabeceras)
    assert me.status_code == 200
    assert me.json()["avatar_url"] is None

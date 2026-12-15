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


def test_el_login_devuelve_la_foto_ya_guardada(http_client, admin_token):
    """Quien ya tiene avatar lo ve desde el primer pintado de la cabecera."""
    assert _dibujo(http_client, admin_token, 1).status_code == 200

    res = http_client.post(f"{API}/auth/login", json={
        "email": "test-admin@ninjasec.local",
        "password": "testpassword123",
    })
    assert res.status_code == 200
    assert res.json()["user"]["avatar_url"] == "gen:1"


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

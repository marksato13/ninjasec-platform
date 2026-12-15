"""La oficina virtual.

Lo que se protege aquí no es el dibujo, que puede cambiar mañana, sino tres
cosas que si se rompen no se notan mirando la pantalla:

1. Que nadie pueda editar la presencia de otro.
2. Que quien no se ha configurado aparezca igualmente, con los valores por
   defecto, en vez de faltar de la planta.
3. Que un estado o una herramienta inventados se rechacen, y no lleguen a la
   base para reventar el dibujo más tarde.
"""

from tests.conftest import API

RUTA = f"{API}/office"


def _cabeceras(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_la_planta_sale_entera_sin_configurar_nada(http_client, admin_token):
    """Nadie tiene que configurarse para aparecer."""
    res = http_client.get(RUTA, headers=_cabeceras(admin_token))
    assert res.status_code == 200
    cuerpo = res.json()
    assert cuerpo["people"], "la oficina no puede salir vacía habiendo usuarios"
    yo = cuerpo["people"][0]
    assert yo["status"] == "ausente"
    assert yo["device_kind"] == "ninguno"
    assert yo["tools"] == []
    assert yo["initials"], "las iniciales se calculan, no se guardan"


def test_el_catalogo_viaja_con_la_planta(http_client, admin_token):
    """La pantalla no debería llevar los estados escritos a mano.

    Si los lleva, añadir uno obliga a tocar backend y frontend a la vez y a
    desplegarlos en orden; mandándolos aquí, basta con el backend.
    """
    cuerpo = http_client.get(RUTA, headers=_cabeceras(admin_token)).json()
    assert "programando" in cuerpo["states"]
    assert "descansando" in cuerpo["states"]
    assert "thinkpad" in cuerpo["devices"]
    assert "claude" in cuerpo["tool_catalog"]


def test_editar_lo_mio_crea_la_fila_la_primera_vez(http_client, admin_token):
    res = http_client.put(
        f"{RUTA}/me",
        json={"status": "programando", "device_kind": "thinkpad",
              "device_label": "ThinkPad X1", "tools": ["claude", "codex"]},
        headers=_cabeceras(admin_token),
    )
    assert res.status_code == 200
    cuerpo = res.json()
    assert cuerpo["status"] == "programando"
    assert cuerpo["device_label"] == "ThinkPad X1"
    assert cuerpo["tools"] == ["claude", "codex"]

    # Y se ve desde la planta, no solo en la respuesta de la edición.
    planta = http_client.get(RUTA, headers=_cabeceras(admin_token)).json()
    yo = next(p for p in planta["people"] if p["user_id"] == cuerpo["user_id"])
    assert yo["status"] == "programando"


def test_solo_se_cambia_lo_que_se_manda(http_client, admin_token):
    """La pantalla manda un campo y no debe perder los demás."""
    http_client.put(
        f"{RUTA}/me",
        json={"status": "programando", "device_kind": "macbook", "outfit_color": "#22c55e"},
        headers=_cabeceras(admin_token),
    )
    res = http_client.put(f"{RUTA}/me", json={"status": "descansando"}, headers=_cabeceras(admin_token))
    assert res.status_code == 200
    assert res.json()["status"] == "descansando"
    assert res.json()["device_kind"] == "macbook", "cambiar el estado no debe borrar el equipo"
    assert res.json()["outfit_color"] == "#22c55e"


def test_las_herramientas_se_ordenan_y_no_se_repiten(http_client, admin_token):
    """Dos ediciones iguales en distinto orden no deben verse distintas."""
    res = http_client.put(
        f"{RUTA}/me",
        json={"tools": ["codex", "claude", "codex"]},
        headers=_cabeceras(admin_token),
    )
    assert res.status_code == 200
    assert res.json()["tools"] == ["claude", "codex"]


def test_un_estado_inventado_se_rechaza(http_client, admin_token):
    res = http_client.put(f"{RUTA}/me", json={"status": "bailando"}, headers=_cabeceras(admin_token))
    assert res.status_code == 422


def test_una_herramienta_inventada_se_rechaza(http_client, admin_token):
    res = http_client.put(f"{RUTA}/me", json={"tools": ["copilot"]}, headers=_cabeceras(admin_token))
    assert res.status_code == 422


def test_un_color_que_no_es_color_se_rechaza(http_client, admin_token):
    """Sin esto, un `javascript:` o un `red;` acabarían en un atributo style."""
    res = http_client.put(f"{RUTA}/me", json={"outfit_color": "red"}, headers=_cabeceras(admin_token))
    assert res.status_code == 422


def test_sin_sesion_no_se_ve_la_oficina(http_client):
    """Quién está y qué hace es información interna."""
    assert http_client.get(RUTA).status_code in (401, 403)
    assert http_client.put(f"{RUTA}/me", json={"status": "programando"}).status_code in (401, 403)


# La oficina también respeta el filtro por línea. Esa prueba vive en
# `test_filtro_por_linea.py`, que es donde está la fixture con las dos líneas
# montadas y donde un lector la busca.


def test_no_existe_forma_de_editar_a_otro(http_client, admin_token):
    """Deliberado: la oficina enseña quién está, no vigila a nadie.

    Si alguien añade un PUT por id, esta prueba falla y obliga a discutirlo.
    """
    for ruta in (f"{RUTA}/1", f"{RUTA}/people/1", f"{RUTA}/2"):
        res = http_client.put(ruta, json={"status": "jugando"}, headers=_cabeceras(admin_token))
        assert res.status_code in (404, 405), f"{ruta} no debería aceptar ediciones de terceros"

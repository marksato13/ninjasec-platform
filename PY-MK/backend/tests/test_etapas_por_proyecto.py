"""Etapas por proyecto: cada proyecto nombra, pesa y mide sus etapas.

Lo que no puede romperse: sin configurar, todo se ve como antes; solo un admin las cambia;
la etapa en curso no se puede quitar, y lo puesto a mano gana al cálculo.
"""

from __future__ import annotations

import pytest

from app.db.models.project_phase import ProjectPhase
from tests.test_seguimiento import API, _auth, fase, mundo, org, ver  # noqa: F401  (fixtures)


@pytest.fixture(autouse=True)
def sin_etapas(db):
    yield
    db.query(ProjectPhase).delete()
    db.commit()


def etapas(http_client, headers, pid, cuerpo=None):
    if cuerpo is None:
        return http_client.get(f"{API}/tracking/projects/{pid}/phases", headers=headers)
    return http_client.put(f"{API}/tracking/projects/{pid}/phases", headers=headers, json=cuerpo)


def test_sin_configurar_se_ve_como_antes(http_client, mundo):
    v = ver(http_client, mundo["t_a"], mundo["p_infra"]).json()
    assert [f["key"] for f in v["phases"]] == [
        "diagnostico", "planificacion", "implementacion", "transferencia", "acompanamiento"]
    assert all(f["source"] == "linea" and f["weight"] == 1 for f in v["phases"])
    assert [f["percent"] for f in v["phases"]] == [0, 0, 0, 0, 0]


def test_el_admin_renombra_quita_y_pesa_etapas(http_client, mundo):
    pid, h = mundo["p_infra"], mundo["h"]
    r = etapas(http_client, h, pid, [
        {"key": "diagnostico", "label": "Levantamiento", "description": "Audios y visitas", "weight": 1, "percent": 100},
        {"key": "planificacion", "label": "Prototipo", "weight": 3, "percent": 50},
        {"key": "acompanamiento", "label": "Soporte", "enabled": False},
    ])
    assert r.status_code == 200, r.text
    assert [e["key"] for e in r.json()] == [
        "diagnostico", "planificacion", "implementacion", "transferencia", "acompanamiento"]

    v = ver(http_client, mundo["t_a"], pid).json()
    claves = [f["key"] for f in v["phases"]]
    assert "acompanamiento" not in claves
    primera = v["phases"][0]
    assert (primera["label"], primera["description"], primera["percent"], primera["source"]) == (
        "Levantamiento", "Audios y visitas", 100, "manual")
    # Ponderado: (100*1 + 50*3 + 0*1 + 0*1) / 6 = 41,67
    assert v["progress_percent"] == 42


def test_lo_que_no_se_toca_queda_con_su_valor(http_client, mundo):
    pid, h = mundo["p_infra"], mundo["h"]
    etapas(http_client, h, pid, [{"key": "transferencia", "label": "Capacitación", "weight": 2}])
    r = etapas(http_client, h, pid).json()
    trans = next(e for e in r if e["key"] == "transferencia")
    otra = next(e for e in r if e["key"] == "implementacion")
    assert (trans["label"], trans["weight"], trans["percent"]) == ("Capacitación", 2, None)
    assert (otra["label"], otra["enabled"], otra["weight"]) == (otra["default_label"], True, 1)


def test_no_se_quita_la_etapa_en_curso(http_client, mundo):
    r = etapas(http_client, mundo["h"], mundo["p_infra"], [{"key": "diagnostico", "label": "Inicio", "enabled": False}])
    assert r.status_code == 409


def test_no_se_pasa_a_una_etapa_que_no_aplica(http_client, mundo):
    pid, h = mundo["p_infra"], mundo["h"]
    etapas(http_client, h, pid, [{"key": "transferencia", "label": "Entrega", "enabled": False}])
    assert fase(http_client, h["Authorization"].split()[1], pid, "transferencia").status_code == 422


def test_el_cambio_de_etapa_se_anuncia_con_el_nombre_propio(http_client, mundo):
    pid, h = mundo["p_infra"], mundo["h"]
    etapas(http_client, h, pid, [{"key": "planificacion", "label": "Prototipo"}])
    r = fase(http_client, h["Authorization"].split()[1], pid, "planificacion")
    assert r.status_code == 200, r.text
    assert r.json()["updates"][0]["title"] == "Pasamos a: Prototipo"


@pytest.mark.parametrize("cuerpo", [
    [{"key": "inventada", "label": "Algo"}],
    [{"key": "diagnostico", "label": "A"}],
    [{"key": "diagnostico", "label": "Uno"}, {"key": "diagnostico", "label": "Dos"}],
    [{"key": "diagnostico", "label": "Uno", "percent": 101}],
    [{"key": "diagnostico", "label": "Uno", "weight": 11}],
    [],
])
def test_etapas_mal_formadas_se_rechazan(http_client, mundo, cuerpo):
    assert etapas(http_client, mundo["h"], mundo["p_infra"], cuerpo).status_code == 422


def test_solo_un_admin_las_cambia(http_client, mundo):
    cuerpo = [{"key": "planificacion", "label": "Diseño"}]
    assert etapas(http_client, _auth(mundo["t_miembro"]), mundo["p_infra"], cuerpo).status_code == 403
    assert etapas(http_client, _auth(mundo["t_a"]), mundo["p_infra"], cuerpo).status_code == 403
    # Un cliente ajeno ni siquiera sabe que existe.
    assert etapas(http_client, _auth(mundo["t_b"]), mundo["p_infra"], cuerpo).status_code == 404
    assert etapas(http_client, _auth(mundo["t_ajeno"]), mundo["p_infra"]).status_code == 404

"""Acceso desde proyectos relacionados y revocación de un contrato ya confirmado."""

from sqlalchemy import select

from app.db.models.alliance import AllianceAssignment
from tests.test_alliance_profit import history, post, project_profit, terms  # noqa: F401
from tests.test_seguimiento import API, _auth, mundo, org  # noqa: F401


def test_project_links_and_revocation_with_active_sessions(db, http_client, mundo, project_profit):
    profit, ((north_id, north), (south_id, south)) = project_profit
    projects = f"{API}/alliances/projects"
    project_id, related_id = mundo["p_infra"], mundo["p_b"]
    detail = f"{projects}/{project_id}"
    related = f"{projects}/{related_id}"
    links = f"{API}/projects/{project_id}/links"
    admin, client = mundo["h"], _auth(mundo["t_a"])

    post(http_client, links, admin, {"to_project_id": related_id, "kind": "related"})
    assert [row["project_id"] for row in history(http_client, links, admin)] == [related_id]
    agreement = post(http_client, profit + "/agreements", admin, terms(north_id, south_id))
    post(http_client, f"{profit}/{agreement['id']}/confirm", admin)

    def listed(headers):
        return {row["id"] for row in history(http_client, projects, headers)}

    menu = f"{API}/navigation/me"
    own = history(http_client, menu, north)
    assert own["portal"] == ["/portal/projects"]
    assert own["lines"] == {"/portal/projects": "comun"}
    initial_records = {}
    for headers, partner_id in ((north, north_id), (south, south_id)):
        assert project_id in listed(headers)
        assert related_id not in listed(headers)
        assignment, = history(http_client, detail, headers)["assignments"]
        assert assignment["partner_id"] == partner_id
        record, = history(http_client, profit, headers)
        allocation, = record["allocations"]
        assert allocation["partner_id"] == partner_id
        initial_records[partner_id] = record

    for headers in (north, south, client):
        assert http_client.get(links, headers=headers).status_code == 403
        assert http_client.get(related, headers=headers).status_code == 404
    client_view = history(http_client, detail, client)
    assert client_view["assignments"] == client_view["settlements"] == []
    assert http_client.get(profit, headers=client).status_code == 403

    # La revocación se simula en la base de pruebas. Se reutilizan ambas sesiones.
    revoked = db.scalars(select(AllianceAssignment).where(
        AllianceAssignment.project_id == project_id, AllianceAssignment.partner_id == north_id,
    )).one()
    db.delete(revoked)
    db.commit()

    without_contract = history(http_client, menu, north)
    assert without_contract["portal"] == [] and without_contract["lines"] == {}
    assert history(http_client, menu, south)["portal"] == ["/portal/projects"]
    assert project_id not in listed(north)
    for path in (detail, profit):
        assert http_client.get(path, headers=north).status_code == 404
    assert project_id in listed(south)
    remaining, = history(http_client, detail, south)["assignments"]
    assert remaining["partner_id"] == south_id
    remaining_record, = history(http_client, profit, south)
    assert remaining_record == initial_records[south_id]
    assert history(http_client, detail, client) == client_view

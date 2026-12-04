from datetime import datetime
from io import BytesIO

import openpyxl
import pytest

from app.db.models.client import Client
from app.db.models.enums import TicketPriority
from app.db.models.support_ticket import SupportTicket


TICKETS_API = "/api/v1/support-tickets"


@pytest.fixture
def tickets_by_opening_date(db, seed_data):
    client = Client(organization_id=seed_data["org"].id, company_name="Rango de tickets")
    db.add(client)
    db.flush()
    tickets = [
        ("Anterior al rango", datetime(2026, 11, 30, 23, 59, 59)),
        ("Primer día", datetime(2026, 12, 1, 18)),
        ("Medianoche del último día", datetime(2026, 12, 3)),
        ("Mediodía del último día", datetime(2026, 12, 3, 12)),
        ("Final del último día", datetime(2026, 12, 3, 23, 59, 59, 999999)),
        ("Día siguiente", datetime(2026, 12, 4)),
    ]
    db.add_all(
        SupportTicket(
            organization_id=client.organization_id,
            client_id=client.id,
            title=title,
            opened_at=opened_at,
            priority=TicketPriority.MEDIUM,
        )
        for title, opened_at in tickets
    )
    db.commit()
    return client.id


@pytest.mark.parametrize(
    ("date_to", "expected_titles"),
    [
        ("2026-12-03", [
            "Final del último día",
            "Mediodía del último día",
            "Medianoche del último día",
            "Primer día",
        ]),
        ("2026-12-03T12:00:00", [
            "Mediodía del último día",
            "Medianoche del último día",
            "Primer día",
        ]),
        ("2026-12-03T00:00:00", ["Medianoche del último día", "Primer día"]),
        ("2026-12-03T07:00:00-05:00", [
            "Mediodía del último día",
            "Medianoche del último día",
            "Primer día",
        ]),
    ],
)
def test_ticket_date_range_is_shared(
    http_client, admin_token, tickets_by_opening_date, date_to, expected_titles,
):
    headers = {"Authorization": f"Bearer {admin_token}"}
    params = {
        "client_id": tickets_by_opening_date,
        "date_from": "2026-12-01",
        "date_to": date_to,
    }
    listing = http_client.get(f"{TICKETS_API}/", params=params, headers=headers)
    stats = http_client.get(f"{TICKETS_API}/stats", params=params, headers=headers)
    xlsx = http_client.get(f"{TICKETS_API}/export-xlsx", params=params, headers=headers)
    for response in (listing, stats, xlsx):
        assert response.status_code == 200, response.text
    assert [ticket["title"] for ticket in listing.json()] == expected_titles
    assert stats.json()["total"] == len(expected_titles)
    workbook = openpyxl.load_workbook(BytesIO(xlsx.content), read_only=True)
    try:
        assert [row[2] for row in list(workbook.active.values)[1:]] == expected_titles
    finally:
        workbook.close()


@pytest.mark.parametrize("route", ["/", "/stats", "/export-xlsx"])
def test_ticket_date_range_rejects_invalid_end(http_client, admin_token, route):
    response = http_client.get(
        f"{TICKETS_API}{route}",
        params={"date_to": "2026-02-30"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.status_code == 422
    error = response.json()
    assert error["type"] == "validation_error"
    assert any(item["loc"][:2] == ["query", "date_to"] for item in error["details"])

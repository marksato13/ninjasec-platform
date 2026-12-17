"""24-P2. Atención interna registrada en tickets de seguridad para A.5.24."""

from datetime import UTC, datetime, timedelta

import pytest

from app.db.models.business_line import BusinessLine, ClientLine, UserLine
from app.db.models.compliance import ClientControlStatus, ComplianceControl, ComplianceFramework
from app.db.models.enums import RoleCode, TicketPriority, TicketStatus
from app.db.models.support_ticket import SupportTicket, SupportTicketEvent
from app.db.seed import seed_compliance_catalog
from tests.conftest import API
from tests.test_accesos_niveles import _niveles
from tests.test_compliance_soa import _client
from tests.test_modulos_por_persona import AD, CL, CO, SA, _escenario

URL = f"{API}/compliance/evidence/incidents"
OPENED = datetime(2025, 10, 1, 23, 58)


@pytest.fixture
def case(db, seed_data):
    return _escenario(db)


def _ticket(db, case, *, client=None, category="incident", kind="incidencia", opened=OPENED):
    ticket = SupportTicket(
        organization_id=case.org, client_id=client if client is not None else case.c,
        title="Título de prueba", description="Descripción privada", priority=TicketPriority.HIGH,
        category=category, kind=kind, opened_at=opened,
    )
    db.add(ticket)
    db.flush()
    return ticket


def _event(db, ticket, user, minutes, *, seconds=0, previous="open", current="in_progress", event_type="status_change"):
    db.add(SupportTicketEvent(
        ticket_id=ticket.id, user_id=user, event_type=event_type, notes="Nota interna de prueba",
        from_status=previous, to_status=current, created_at=ticket.opened_at + timedelta(minutes=minutes, seconds=seconds),
    ))


def _get(http_client, headers, client_id, status=200):
    result = http_client.get(URL, headers=headers, params={"client_id": client_id})
    assert result.status_code == status, result.text
    return result.json()


def test_first_valid_transition_by_internal_staff_is_counted_once_even_after_closure(db, http_client, case):
    foreign = _escenario(db)
    ticket = _ticket(db, case, category=" InCident ")
    ticket.status = TicketStatus.CLOSED
    ticket.closed_at = OPENED + timedelta(hours=3)
    ticket.resolution = "Resolución de prueba"
    # El orden de inserción no es necesariamente el de los hechos.
    _event(db, ticket, case.u[SA], 45, previous="pending")
    _event(db, ticket, case.u[CO], 12, seconds=59)
    _event(db, ticket, case.u[AD], -1)
    _event(db, ticket, case.u[AD], 1, event_type="manual_note")
    _event(db, ticket, case.u[AD], 2, current="pending")
    _event(db, ticket, case.u[AD], 3, previous="resolved")
    _event(db, ticket, case.u[CL], 4)
    _event(db, ticket, case.u[RoleCode.PARTNER], 5)
    _event(db, ticket, foreign.u[SA], 6)
    _event(db, ticket, None, 7)
    db.commit()

    assert _get(http_client, case.h[AD], case.c) == {
        "client_id": case.c, "total": 1, "with_attention": 1,
        "items": [{
            "ticket_id": ticket.id, "status": "closed", "opened_at": OPENED.isoformat() + "Z",
            "first_attention_at": (OPENED + timedelta(minutes=12, seconds=59)).isoformat() + "Z", "attention_minutes": 12,
        }],
    }


def test_only_security_incidents_for_this_client_are_included(db, http_client, case):
    other = _client(db, case.org, "B")
    external = _escenario(db)
    for category in ("support", "maintenance", "request", None):
        _ticket(db, case, category=category)
    _ticket(db, case, kind="cambio")
    _event(db, _ticket(db, case, client=other.id), case.u[AD], 5)
    _event(db, _ticket(db, external), external.u[AD], 10)
    db.commit()
    assert _get(http_client, case.h[SA], case.c) == {
        "client_id": case.c, "total": 0, "with_attention": 0, "items": [],
    }
    assert _get(http_client, case.h[SA], other.id)["with_attention"] == 1


def test_totals_include_tickets_outside_the_hundred_most_recent(db, http_client, case):
    # El más antiguo tiene el último id y es el único con atención.
    recent = [_ticket(db, case, opened=OPENED - timedelta(hours=i)) for i in range(100)]
    oldest = _ticket(db, case, opened=OPENED - timedelta(days=8))
    _event(db, oldest, case.u[AD], 15, previous="pending")
    db.commit()

    data = _get(http_client, case.h[AD], case.c)
    assert (data["total"], data["with_attention"]) == (101, 1)
    assert [item["ticket_id"] for item in data["items"]] == [row.id for row in recent]
    assert all(item["first_attention_at"] is None and item["attention_minutes"] is None for item in data["items"])


def test_same_opening_time_orders_by_id_and_distinguishes_zero_minutes_from_missing(db, http_client, case):
    pending = _ticket(db, case)
    attended = _ticket(db, case)
    _event(db, attended, case.u[AD], 0, seconds=30)
    db.commit()
    result = _get(http_client, case.h[AD], case.c)
    assert result["with_attention"] == 1
    assert [(row["ticket_id"], row["attention_minutes"]) for row in result["items"]] == [
        (attended.id, 0), (pending.id, None),
    ]


def test_evidence_follows_real_ticket_updates_and_keeps_the_soa_unchanged(db, http_client, case):
    seed_compliance_catalog(db)
    framework = db.query(ComplianceFramework).filter_by(slug="iso-27001-2022").one()
    control = db.query(ComplianceControl).filter_by(framework_id=framework.id, code="A.5.24").one()
    status = ClientControlStatus(
        client_id=case.c, control_id=control.id, implementation_status="partial", maturity_level=3,
    )
    db.add(status)
    ticket = _ticket(db, case)
    db.commit()
    previous = status.id, status.updated_at
    headers = case.h[AD]
    path = f"{API}/support-tickets/{ticket.id}"

    # La API admite nombres de evento libres. Una nota carece de transición.
    note = http_client.post(f"{path}/events", headers=headers, json={"event_type": "status_change", "notes": "Nota"})
    assert note.status_code == 201, note.text
    first = _get(http_client, headers, case.c)
    assert first["with_attention"] == 0
    assert first["items"] == [{
        "ticket_id": ticket.id, "status": "open", "opened_at": OPENED.isoformat() + "Z",
        "first_attention_at": None, "attention_minutes": None,
    }]

    response = http_client.patch(path, headers=headers, json={"status": "in_progress"})
    assert response.status_code == 200, response.text
    event = db.query(SupportTicketEvent).filter_by(ticket_id=ticket.id, to_status="in_progress").one()
    second = _get(http_client, headers, case.c)
    assert second["with_attention"] == 1
    assert second["items"][0]["status"] == "in_progress"
    recorded = second["items"][0]["first_attention_at"]
    assert recorded.endswith("Z")
    assert datetime.fromisoformat(recorded) == event.created_at.replace(tzinfo=UTC)
    db.expire_all()
    [current] = db.query(ClientControlStatus).filter_by(client_id=case.c).all()
    assert (current.id, current.updated_at) == previous
    assert (current.implementation_status, current.maturity_level) == ("partial", 3)


def test_client_required_and_other_organizations_hidden(db, http_client, case):
    foreign = _escenario(db)
    assert http_client.get(URL, headers=case.h[AD]).status_code == 422
    for role in (AD, SA):
        _get(http_client, case.h[role], foreign.c, status=404)


def test_shared_client_only_counts_tickets_in_the_admins_line(db, http_client, case):
    security = BusinessLine(organization_id=case.org, code="sec", name="Seguridad", family="sec")
    development = BusinessLine(organization_id=case.org, code="dev", name="Desarrollo", family="dev")
    db.add_all([security, development])
    db.flush()
    db.add_all([
        UserLine(user_id=case.u[AD], line_id=security.id),
        ClientLine(client_id=case.c, line_id=security.id),
        ClientLine(client_id=case.c, line_id=development.id),
    ])
    visible = _ticket(db, case)
    visible.line_id = security.id
    hidden = _ticket(db, case)
    hidden.line_id = development.id
    _event(db, hidden, case.u[SA], 3)
    db.commit()

    result = _get(http_client, case.h[AD], case.c)
    assert (result["total"], result["with_attention"]) == (1, 0)
    assert [row["ticket_id"] for row in result["items"]] == [visible.id]


def test_collaborator_only_sees_assigned_client(db, http_client, case):
    other = _client(db, case.org, "Sin asignar")
    _get(http_client, case.h[CO], case.c, status=404)
    ticket = _ticket(db, case)
    ticket.assigned_to = case.u[CO]
    _event(db, ticket, case.u[SA], 11, previous="pending")
    db.commit()
    data = _get(http_client, case.h[CO], case.c)
    assert data["items"][0]["attention_minutes"] == 11
    _get(http_client, case.h[CO], other.id, status=404)


@pytest.mark.parametrize("role", [CL, RoleCode.PARTNER])
def test_portal_roles_are_forbidden(http_client, case, role):
    _get(http_client, case.h[role], case.c, status=403)


@pytest.mark.parametrize("module", ["sgsi", "tickets"])
def test_both_modules_require_read_access(http_client, case, module):
    levels = {"sgsi": "read", "tickets": "read"}
    assert _niveles(http_client, case, AD, modules=levels).status_code == 200
    _get(http_client, case.h[AD], case.c)
    assert _niveles(http_client, case, AD, modules={module: "none"}).status_code == 200
    _get(http_client, case.h[AD], case.c, status=403)

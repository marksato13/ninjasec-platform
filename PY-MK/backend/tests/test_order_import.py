"""36-P-07. Solo se concilian filas aprobadas y se mantiene una OT por cotización."""

from importlib import import_module
from io import BytesIO

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from openpyxl import Workbook, load_workbook
from sqlalchemy import create_engine, inspect, select

from app.db.models.enums import RoleCode
from tests.conftest import API
from tests.test_modulos_por_persona import _escenario, AD
from tests.work_orders_util import AuditLog, Caso, Quote, WorkEvent, WorkOrder, WorkRequest, usuario

pytestmark = pytest.mark.usefixtures("seed_data")
PATH = "/work-orders/import"
RUC = "20000000001"


@pytest.fixture
def c(db, http_client):
    case = Caso(db, http_client)
    case.cliente.tax_id = RUC
    db.commit()
    return case


def xlsx(*rows):
    book = Workbook()
    book.active.append(["N.º de orden", "Cotización", "RUC", "Moneda", "Importe"])
    for row in rows:
        book.active.append(row)
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


def send(c, data, digest=None, who=None, filename="prueba.xlsx"):
    step = "preview" if digest is None else "confirm"
    return c.h.post(f"{API}{PATH}/{step}", headers=who or c.admin,
                    files={"file": (filename, data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
                    data={} if digest is None else {"digest": digest})


def reference(c, db):
    oid = c.orden()
    order = db.get(WorkOrder, oid)
    return order, ["LEG-100", db.get(Quote, order.quote_id).number, RUC, "PEN", "242.14"]


def test_preview_confirm_and_replay(c, db):
    order, row = reference(c, db)
    original = order.number
    data = xlsx(row, ["", "", RUC, "PEN", 4], ["LEG-2", "OTRA", RUC, "USD", 10])
    result = send(c, data)
    assert result.status_code == 200, result.text
    preview = result.json()
    assert [r["status"] for r in preview["rows"]] == ["ready", "invalid", "conflict"]
    assert preview["ready"] == 1 and preview["imported"] == 0
    assert send(c, data).json() == preview
    db.refresh(order)
    assert order.external_number is None
    assert send(c, data, preview["digest"]).json()["rows"][0]["status"] == "imported"
    db.refresh(order)
    assert (order.external_number, order.number, order.status) == ("LEG-100", original, "pending_assignment")
    assert c.get(f"/work-orders/{order.id}", c.admin).json()["external_number"] == "LEG-100"
    assert "LEG-100" not in c.get(f"/work-orders/{order.id}", c.cli).text
    assert send(c, data, preview["digest"]).status_code == 409
    assert send(c, data).json()["rows"][0]["status"] == "duplicate"
    assert db.query(WorkOrder).filter_by(quote_id=order.quote_id).count() == 1
    assert db.query(AuditLog).filter_by(organization_id=c.org, action="work_order.imported").count() == 1
    assert db.query(WorkEvent).filter_by(work_order_id=order.id, internal=True).count() == 1


def test_reconcile_mixed_workbook_preserves_orders_on_replay(c, db):
    """36-P-07. Once filas sintéticas, ocho conciliables y tres observadas."""
    rows = []
    expected = {}
    for index in range(10):
        order, row = reference(c, db)
        row[0] = f"EXT-{index + 1}"
        if index % 2:
            assigned = c.post(f"/work-orders/{order.id}/assign", c.admin, {"assigned_to": c.tec_u.id})
            assert assigned.status_code == 200, assigned.text
        expected[order.id] = (
            order.number,
            row[0] if index < 8 else None,
            "assigned" if index % 2 else "pending_assignment",
            c.tec_u.id if index % 2 else None,
        )
        rows.append(row)

    rows[8][-1] = None
    rows[9][-1] = "242.15"  # Un céntimo más que la cotización.
    rows.append(["EXT-11", "COT-DESCONOCIDA", RUC, "PEN", "242.14"])
    data = xlsx(*rows)
    issues = ["invalid", "conflict", "conflict"]

    preview = send(c, data).json()
    assert [row["status"] for row in preview["rows"]] == ["ready"] * 8 + issues
    assert preview["ready"] == 8 and preview["imported"] == 0

    result = send(c, data, preview["digest"]).json()
    assert [row["status"] for row in result["rows"]] == ["imported"] * 8 + issues
    assert result["imported"] == 8
    replay = send(c, data).json()
    assert [row["status"] for row in replay["rows"]] == ["duplicate"] * 8 + issues
    assert replay["ready"] == replay["imported"] == 0

    db.expire_all()
    orders = db.scalars(select(WorkOrder).where(WorkOrder.id.in_(expected.keys()))).all()
    assert {
        order.id: (order.number, order.external_number, order.status, order.assigned_to)
        for order in orders
    } == expected
    assert db.query(WorkOrder).filter(WorkOrder.quote_id.in_([order.quote_id for order in orders])).count() == 10


def test_approved_quote_without_historical_order(c, db):
    rid, qid = c.enviada()
    q = db.get(Quote, qid)
    data = xlsx(["LEG-1", q.number, RUC, "PEN", "242,14"])
    assert send(c, data).json()["ready"] == 0
    # Solo en SQLite de prueba, reproducir una aprobación histórica antes de disponer de R-06.
    q.status, q.decided_at = "approved", q.created_at
    db.get(WorkRequest, rid).status = "converted"
    db.commit()
    preview = send(c, data).json()
    assert preview["ready"] == 1
    assert send(c, data, preview["digest"]).json()["imported"] == 1
    order = db.scalars(select(WorkOrder).where(WorkOrder.quote_id == qid)).one()
    assert (order.external_number, order.status, order.assigned_to) == ("LEG-1", "pending_assignment", None)
    assert send(c, data).json()["ready"] == 0


def test_file_and_state_must_match(c, db):
    order, row = reference(c, db)
    data = xlsx(row)
    digest = send(c, data).json()["digest"]
    other = xlsx(["LEG-2", *row[1:]])
    assert send(c, other, digest).status_code == 409
    assert c.post(f"/work-orders/{order.id}/assign", c.admin, {"assigned_to": c.tec_u.id}).status_code == 200
    assert send(c, data, digest).status_code == 409
    assert send(c, data, send(c, data).json()["digest"]).json()["imported"] == 1
    db.refresh(order)
    assert order.status == "assigned" and order.assigned_to == c.tec_u.id
    assert "LEG-100" not in c.get(f"/work-orders/{order.id}", c.tec).text
    assert send(c, other).json()["ready"] == 0


def test_wrong_totals_ruc_and_existing_number(c, db):
    order, row = reference(c, db)
    for column, value in [(0, "OT-999999"), (1, "COT-999"), (2, "20999999999"), (3, "USD"), (4, "1.99"), (4, "242.15")]:
        wrong = row.copy()
        wrong[column] = value
        preview = send(c, xlsx(wrong)).json()
        assert preview["rows"][0]["status"] == "conflict"
    assert send(c, xlsx(row, row)).json()["ready"] == 0
    assert send(c, xlsx([order.number, *row[1:]])).json()["rows"][0]["status"] == "duplicate"


def test_permissions_and_scope(c, db, http_client):
    _, row = reference(c, db)
    data = xlsx(row)
    preview = send(c, data).json()
    other = _escenario(db)
    assert send(c, data, who=other.h[AD]).json()["ready"] == 0
    assert send(c, data, preview["digest"], other.h[AD]).status_code == 409
    for role in (c.cli, c.tec):
        assert c.get(PATH + "/template", role).status_code == 403
        assert send(c, data, who=role).status_code == 403
        assert send(c, data, preview["digest"], role).status_code == 403
    _, admin = usuario(db, http_client, c.org, RoleCode.SUPER_ADMIN)
    assert send(c, data, preview["digest"], admin).status_code == 409
    for key in ("clients", "quotes", "work-orders"):
        levels = {name: ("read" if key == "work-orders" else "none") if key == name else "write"
                  for name in ("clients", "quotes", "work-orders")}
        assert http_client.put(f"{API}/module-access/{c.admin_u.id}/levels", headers=admin,
                               json={"modules": levels}).status_code == 200
        assert send(c, data).status_code == 403
        assert send(c, data, preview["digest"]).status_code == 403


def test_rejected_uploads_and_template(c):
    for data, name, code in [(b"invalid", "file.xls", 422), (b"x", "file.xlsx", 422),
                             (b"x" * (2 * 1024**2 + 1), "file.xlsx", 413)]:
        assert send(c, data, filename=name).status_code == code
    template = c.get(PATH + "/template", c.admin)
    assert template.status_code == 200
    book = load_workbook(BytesIO(template.content))
    sheet = book["Origen"]
    for i, value in enumerate(["ABC", "COT-1", RUC, "USD", 10], 1):
        sheet.cell(2, i, value)
    stream = BytesIO()
    book.save(stream)
    result = send(c, stream.getvalue())
    assert result.status_code == 200
    assert result.json()["rows"][0]["status"] == "conflict"


def test_reference_migration():
    migration = import_module("app.db.migrations.versions.20261221_14_order_reference")
    with create_engine("sqlite://").begin() as conn, Operations.context(MigrationContext.configure(conn)):
        conn.exec_driver_sql("CREATE TABLE work_orders (id INTEGER PRIMARY KEY, organization_id INTEGER)")
        conn.exec_driver_sql("INSERT INTO work_orders VALUES (1, 2)")
        migration.upgrade()
        assert conn.exec_driver_sql("SELECT external_number FROM work_orders").scalar() is None
        assert inspect(conn).get_indexes("work_orders")[0]["unique"]
        migration.downgrade()
        assert [c["name"] for c in inspect(conn).get_columns("work_orders")] == ["id", "organization_id"]

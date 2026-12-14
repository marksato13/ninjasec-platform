"""Conciliación de órdenes históricas sin inferir aprobaciones del cliente."""

from __future__ import annotations

from collections import defaultdict
from hashlib import sha256
from hmac import compare_digest
from io import BytesIO
import json
import re

from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from sqlalchemy import or_, select

from app.common.modulos_persona import exigir_destino
from app.db.models.client import Client
from app.db.models.organization import Organization
from app.db.models.work_order import Quote, WorkEvent, WorkOrder, WorkRequest
from app.modules.work_orders.schemas.work_order import OrderImportReport, OrderImportRow
from app.modules.work_orders.services.order_sheet import parse_orders
from app.modules.work_orders.services.work_order_service import SYSTEM, WorkOrderService

MAX_BYTES = 2 * 1024 * 1024


def check_access(srv: WorkOrderService) -> None:
    exigir_destino(srv.db, srv.user, "work-orders", editar=True)
    exigir_destino(srv.db, srv.user, "quotes")
    exigir_destino(srv.db, srv.user, "clients")


def template() -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.title = "Origen"
    sheet.append(["N.º de orden", "Cotización", "RUC", "Moneda", "Importe"])
    for letter in "ABCDE":
        cell = sheet[letter + "1"]
        cell.font = Font(color="FFFFFF", bold=True)
        cell.fill = PatternFill("solid", fgColor="15445C")
        sheet.column_dimensions[letter].width = 24
        for i in range(2, 202):
            sheet[f"{letter}{i}"].number_format = "#,##0.00" if letter == "E" else "@"
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = "A1:E201"
    notes = book.create_sheet("Instrucciones")
    notes.column_dimensions["A"].width = 110
    for text in (
        "Usa solo la pestaña Origen. Escribe valores en las cinco columnas, hasta 200 filas.",
        "Orden es la referencia externa. Cotización debe coincidir con una cotización aprobada en Ninja Tech.",
        "Usa el RUC del cliente (11 dígitos), PEN o USD y el total con los impuestos correspondientes.",
        "Si la orden ya existe, se conserva su número y estado. La revisión indica los conflictos antes de confirmar.",
    ):
        notes.append([text])
    output = BytesIO()
    book.save(output)
    return output.getvalue()


def reconcile(srv: WorkOrderService, data: bytes, digest: str | None = None) -> OrderImportReport:
    check_access(srv)
    try:
        source = parse_orders(data)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    db, org = srv.db, srv.user.organization_id
    valid = [item for item in source if not item.errors]
    numbers = {item.number for item in valid}
    lookup = (select(Quote, WorkRequest, Client)
              .join(WorkRequest, WorkRequest.id == Quote.request_id)
              .join(Client, Client.id == WorkRequest.client_id)
              .where(Quote.organization_id == org, WorkRequest.organization_id == org,
                     Client.organization_id == org, Quote.number.in_([x.quote for x in valid]))
              .order_by(WorkRequest.id, Quote.id))
    if digest is not None:
        # Mantiene el orden de bloqueo de la política y las solicitudes.
        db.scalar(select(Organization.id).where(Organization.id == org).with_for_update())
        lookup = lookup.with_for_update()
    quotes = defaultdict(list)
    for q, request, client in db.execute(lookup.execution_options(populate_existing=True)):
        quotes[q.number].append((q, request, client))
    ids = [q.id for group in quotes.values() for q, _, _ in group]
    orders = select(WorkOrder).where(WorkOrder.organization_id == org, or_(
        WorkOrder.quote_id.in_(ids), WorkOrder.number.in_(numbers), WorkOrder.external_number.in_(numbers)
    )).order_by(WorkOrder.id)
    if digest is not None:
        orders = orders.with_for_update()
    existing = {o.quote_id: o for o in db.scalars(orders.execution_options(populate_existing=True))}
    occupied = {ref for o in existing.values() for ref in (o.number, o.external_number) if ref}
    rows, actions, snapshot = [], [], []
    for item in source:
        row = OrderImportRow(row=item.row, number=item.number, quote=item.quote, tax_id=item.tax_id,
                             currency=item.currency, amount=item.amount, status="conflict", reason="")
        rows.append(row)
        if item.errors:
            row.status, row.reason = "invalid", " · ".join(item.errors)
            continue
        if len(quotes[item.quote]) != 1:
            row.reason = "No se pudo identificar una cotización visible y única."
            continue
        q, request, client = quotes[item.quote][0]
        order = existing.get(q.id)
        if q.status != "approved" or request.status != "converted" or q.decided_at is None:
            row.reason = "Falta la aprobación registrada del cliente o la conversión de la solicitud."
        elif client.tax_id != item.tax_id:
            row.reason = "El RUC no coincide con el cliente de la cotización."
        elif q.currency != item.currency or q.total != item.amount:
            row.reason = "La moneda o el total difieren de la cotización aprobada."
        elif order and order.client_id != client.id:
            row.reason = "La orden y la solicitud no comparten cliente."
        elif order and item.number in (order.number, order.external_number):
            row.status, row.reason = "duplicate", "Esta orden ya está registrada."
        elif order and order.external_number:
            row.reason = "La orden tiene otra referencia de origen."
        elif item.number in occupied or re.fullmatch(r"OT-[0-9]{6,}", item.number):
            row.reason = "Referencia ya usada o reservada para la numeración interna OT- de seis o más cifras."
        else:
            row.status = "ready"
            row.reason = (f"Vincular a {order.number} sin cambiar su estado." if order
                          else "Recuperar la orden faltante, pendiente de asignación.")
            snapshot.append((q.id, request.id, client.id, request.line_id, request.site_id,
                             order.id if order else None, order.status if order else None))
            actions.append((row, q, request, order))
    # La confirmación corresponde a este archivo, identidad y resultado de la revisión.
    signature = sha256(data + json.dumps([org, srv.user.id, snapshot, [
        (r.row, r.status, r.reason) for r in rows
    ]], separators=(",", ":")).encode()).hexdigest()
    report = OrderImportReport(digest=signature, rows=rows, ready=len(actions), imported=0)
    if digest is None:
        return report
    if not compare_digest(signature, digest):
        raise HTTPException(409, "El archivo o las órdenes cambiaron. Vuelve a revisar antes de confirmar.")
    if not actions:
        raise HTTPException(409, "No hay filas listas para importar.")
    for row, q, request, order in actions:
        if order is None:
            order = WorkOrder(organization_id=org, quote_id=q.id, client_id=request.client_id,
                              site_id=request.site_id, number=f"OT-{q.id:06d}", external_number=row.number)
            srv._mover(order, "pending_assignment", SYSTEM, nuevo=True)
        else:
            order.external_number = row.number
        db.add(WorkEvent(organization_id=org, work_order_id=order.id, actor_id=srv.user.id,
                         from_status=order.status, to_status=order.status, internal=True,
                         note="Referencia de Excel conciliada."))
        srv._auditoria.append(("work_order.imported", "work_orders", str(order.id),
                               json.dumps({"row": row.row, "quote_id": q.id})))
        row.status, row.reason = "imported", f"Conciliada con {order.number}."
    srv._confirmar()
    report.ready, report.imported = 0, len(actions)
    return report

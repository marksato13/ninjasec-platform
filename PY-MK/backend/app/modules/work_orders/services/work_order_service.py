"""Solicitudes, cotizaciones y órdenes de trabajo (planificación 36).

- Todo cambio de estado pasa por ``can_transition`` y ``requires_note``, y deja
  su evento y su auditoría en la misma transacción (R-10).
- Toda consulta filtra por ``organization_id``. Lo ajeno devuelve 404.
- Escribir en una solicitud o en sus cotizaciones bloquea antes la fila de la
  solicitud; en una orden, la de la orden. Así dos decisiones a la vez no se pisan.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.common.modulos_persona import exigir_destino
from app.common.deps.auth import CurrentUser
from app.core.time_utils import utcnow
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.client_contact import ClientContact
from app.db.models.client_profile import ClientProfile
from app.db.models.client_site import ClientSite
from app.db.models.enums import RoleCode, UserStatus
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.user import User
from app.db.models.work_order import Quote, QuoteItem, WorkEvent, WorkOrder, WorkRequest
from app.db.models.work_order_project import WorkOrderProject
from app.modules.audit.services.audit_service import AuditService
from app.modules.work_orders.schemas import work_order as sc
from app.modules.work_orders.services.states import (
    ADMIN,
    ASSIGNEE,
    CLIENT,
    SYSTEM,
    can_transition,
    requires_note,
)

MAX_PROYECTOS = 50
IGV = Decimal("0.18")
_CENT = Decimal("0.01")
_MAX = Decimal("9999999999.99")
_ADMINS = {RoleCode.SUPER_ADMIN.value, RoleCode.ADMIN.value}
_TIPO = {WorkRequest: "work_request", Quote: "quote", WorkOrder: "work_order"}
_COLUMNA = {WorkRequest: "request_id", Quote: "quote_id", WorkOrder: "work_order_id"}


def _no(que: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{que} not found")


def _conflicto(texto: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, texto)


def hoy() -> date:
    """La vigencia vence con el día de Lima (UTC-5 todo el año), no con el de UTC."""
    return (utcnow() - timedelta(hours=5)).date()


class WorkOrderService:
    def __init__(self, db: Session, user: CurrentUser):
        self.db = db
        self.user = user
        self.admin = user.role in _ADMINS
        self.client_id: int | None = None
        if user.role == RoleCode.CLIENT.value:
            self.client_id = db.scalar(select(ClientProfile.client_id).where(ClientProfile.user_id == user.id))
        self._auditoria: list[tuple[str, str, str, str]] = []

    # ------------------------------------------------------------ cambios

    def _mover(self, obj, hasta: str, actor: str, nota: str | None = None, interna: bool = False,
               nuevo: bool = False) -> None:
        tipo = _TIPO[type(obj)]
        desde = None if nuevo else obj.status
        if not can_transition(tipo, desde, hasta, actor):
            raise _conflicto("Ese cambio no está permitido en el estado actual.")
        if requires_note(tipo, desde, hasta, actor) and not nota:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Este cambio exige una nota.")
        obj.status = hasta
        if nuevo:
            self.db.add(obj)
        try:
            self.db.flush()
        except IntegrityError:
            self.db.rollback()
            raise _conflicto("Otra persona lo cambió a la vez. Vuelve a cargarlo.") from None
        self.db.add(WorkEvent(
            organization_id=obj.organization_id, from_status=desde, to_status=hasta,
            actor_id=None if actor == SYSTEM else self.user.id, note=nota, internal=interna,
            created_at=utcnow(), **{_COLUMNA[type(obj)]: obj.id},
        ))
        # Sin notas ni montos: la auditoría dice qué pasó.
        self._auditoria.append((f"{tipo}.{hasta}", f"{tipo}s", str(obj.id),
                                json.dumps({"from": desde, "to": hasta, "actor": actor})))

    def _confirmar(self) -> None:
        *previas, ultima = self._auditoria
        self._auditoria = []
        for accion, entidad, ident, meta in previas:
            self.db.add(AuditLog(organization_id=self.user.organization_id, user_id=self.user.id, action=accion,
                                 entity_type=entidad, entity_id=ident, metadata_json=meta))
        accion, entidad, ident, meta = ultima
        try:
            # record() confirma la transacción entera: estados, eventos y auditoría juntos.
            AuditService(self.db).record(self.user.organization_id, accion, entidad, ident, self.user.id, meta)
        except IntegrityError:
            self.db.rollback()
            raise _conflicto("Otra persona lo cambió a la vez. Vuelve a cargarlo.") from None

    # ------------------------------------------------------------ alcance

    def _request(self, request_id: int, bloquear: bool = False) -> WorkRequest:
        stmt = select(WorkRequest).where(
            WorkRequest.id == request_id, WorkRequest.organization_id == self.user.organization_id)
        if not self.admin:
            stmt = stmt.where(WorkRequest.client_id == self.client_id)
        if bloquear:
            stmt = stmt.with_for_update().execution_options(populate_existing=True)
        obj = self.db.scalar(stmt)
        if obj is None:
            raise _no("Work request")
        return obj

    def _quote(self, quote_id: int, bloquear: bool = False) -> tuple[Quote, WorkRequest]:
        request_id = self.db.scalar(select(Quote.request_id).where(
            Quote.id == quote_id, Quote.organization_id == self.user.organization_id))
        if request_id is None:
            raise _no("Quote")
        try:
            req = self._request(request_id, bloquear)
        except HTTPException:
            raise _no("Quote") from None
        q = self.db.scalar(select(Quote).where(Quote.id == quote_id).execution_options(populate_existing=True))
        if q is None or (not self.admin and q.status == "draft"):
            raise _no("Quote")
        return q, req

    def _ordenes(self):
        stmt = select(WorkOrder).where(WorkOrder.organization_id == self.user.organization_id)
        if self.admin:
            return stmt
        if self.user.role == RoleCode.COLLABORATOR.value:
            return stmt.where(WorkOrder.assigned_to == self.user.id)
        return stmt.where(WorkOrder.client_id == self.client_id)

    def _order(self, order_id: int, bloquear: bool = False) -> WorkOrder:
        stmt = self._ordenes().where(WorkOrder.id == order_id)
        if bloquear:
            stmt = stmt.with_for_update().execution_options(populate_existing=True)
        obj = self.db.scalar(stmt)
        if obj is None:
            raise _no("Work order")
        return obj

    def _proyectos(self):
        """Los que esta persona puede ver."""
        stmt = select(Project).where(Project.organization_id == self.user.organization_id)
        if self.admin:
            return stmt
        if self.user.role == RoleCode.COLLABORATOR.value:
            return stmt.where(Project.id.in_(
                select(ProjectMember.project_id).where(ProjectMember.user_id == self.user.id)))
        return stmt.where(Project.client_id.is_not(None), Project.client_id == self.client_id)

    # --------------------------------------------------------- solicitudes

    def list_requests(self, estado: str | None) -> list[sc.WorkRequestOut]:
        stmt = select(WorkRequest).where(WorkRequest.organization_id == self.user.organization_id)
        if not self.admin:
            stmt = stmt.where(WorkRequest.client_id == self.client_id)
        if estado:
            stmt = stmt.where(WorkRequest.status == estado)
        return [sc.WorkRequestOut(**self._campos(r, sc.WorkRequestOut))
                for r in self.db.scalars(stmt.order_by(WorkRequest.id.desc()).limit(500))]

    def get_request(self, request_id: int) -> sc.WorkRequestDetailOut:
        r = self._request(request_id)
        return sc.WorkRequestDetailOut(**self._campos(r, sc.WorkRequestOut), events=self._eventos(r))

    def create_request(self, p: sc.WorkRequestIn) -> sc.WorkRequestDetailOut:
        if self.admin:
            exigir_destino(self.db, self.user, "clients")
        client_id = p.client_id if self.admin else self.client_id
        if client_id is None:
            if self.admin:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "client_id is required")
            raise _no("Client")
        cliente = self.db.scalar(select(Client.id).where(
            Client.id == client_id, Client.organization_id == self.user.organization_id))
        if cliente is None:
            raise _no("Client")
        if p.site_id is not None and self.db.scalar(select(ClientSite.id).where(
                ClientSite.id == p.site_id, ClientSite.client_id == client_id)) is None:
            raise _no("Site")
        r = WorkRequest(organization_id=self.user.organization_id, client_id=client_id, site_id=p.site_id,
                        requested_by=self.user.id, title=p.title, description=p.description, priority=p.priority)
        self._mover(r, "new", ADMIN if self.admin else CLIENT, nuevo=True)
        self._confirmar()
        return self.get_request(r.id)

    def move_request(self, request_id: int, p: sc.WorkRequestStatusIn) -> sc.WorkRequestDetailOut:
        r = self._request(request_id, bloquear=True)
        if p.status == "discarded" and self._abierta(r.id) is not None:
            raise _conflicto("La solicitud tiene una cotización abierta.")
        self._mover(r, p.status, ADMIN, p.note)
        self._confirmar()
        return self.get_request(request_id)

    # -------------------------------------------------------- cotizaciones

    def _abierta(self, request_id: int) -> Quote | None:
        return self.db.scalar(select(Quote).where(
            Quote.request_id == request_id, Quote.status.in_(("draft", "sent")),
        ).execution_options(populate_existing=True))

    def list_quotes(self, estado: str | None, request_id: int | None) -> list[sc.QuoteOut]:
        stmt = select(Quote).join(WorkRequest, WorkRequest.id == Quote.request_id).where(
            Quote.organization_id == self.user.organization_id,
            WorkRequest.organization_id == self.user.organization_id)
        if not self.admin:
            stmt = stmt.where(WorkRequest.client_id == self.client_id, Quote.status != "draft")
        if request_id is not None:
            stmt = stmt.where(Quote.request_id == request_id)
        filas = [self._quote_out(q) for q in self.db.scalars(stmt.order_by(Quote.id.desc()).limit(500))]
        return [f for f in filas if not estado or f.status == estado]

    def get_quote(self, quote_id: int) -> sc.QuoteDetailOut:
        q, _ = self._quote(quote_id)
        return sc.QuoteDetailOut(
            **self._quote_out(q).model_dump(),
            items=[sc.QuoteItemOut(**self._campos(i, sc.QuoteItemOut)) for i in self._items(q.id)],
            events=self._eventos(q))

    def _poner(self, q: Quote, p: sc.QuoteIn) -> None:
        lineas = [(i.quantity * i.unit_price).quantize(_CENT, ROUND_HALF_UP) for i in p.items]
        subtotal = sum(lineas, Decimal("0.00"))
        tax = (subtotal * IGV).quantize(_CENT, ROUND_HALF_UP) if p.with_igv else Decimal("0.00")
        if subtotal + tax > _MAX:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "El total es demasiado grande.")
        q.items = [QuoteItem(organization_id=q.organization_id, kind=i.kind, description=i.description,
                             quantity=i.quantity, unit_price=i.unit_price, line_total=t)
                   for i, t in zip(p.items, lineas)]
        q.subtotal, q.tax, q.total = subtotal, tax, subtotal + tax
        q.currency, q.valid_until = p.currency, p.valid_until

    def _nueva(self, r: WorkRequest, p: sc.QuoteIn) -> Quote:
        ultima = self.db.scalar(select(func.max(Quote.version)).where(Quote.request_id == r.id)) or 0
        q = Quote(organization_id=r.organization_id, request_id=r.id, version=ultima + 1,
                  number=f"COT-{r.id}-{ultima + 1}", created_by=self.user.id)
        self._poner(q, p)
        self._mover(q, "draft", ADMIN, nuevo=True)
        return q

    def create_quote(self, request_id: int, p: sc.QuoteIn) -> sc.QuoteDetailOut:
        r = self._request(request_id, bloquear=True)
        if r.status != "reviewing":
            raise _conflicto("Se cotiza una solicitud en revisión.")
        if self._abierta(r.id) is not None:
            raise _conflicto("Ya hay una cotización abierta.")
        q = self._nueva(r, p)
        self._confirmar()
        return self.get_quote(q.id)

    def update_quote(self, quote_id: int, p: sc.QuoteIn) -> sc.QuoteDetailOut:
        q, _ = self._quote(quote_id, bloquear=True)
        if q.status != "draft":
            raise _conflicto("Solo se edita un borrador. Crea una versión nueva.")
        self._poner(q, p)
        self._auditoria.append(("quote.updated", "quotes", str(q.id), "{}"))
        self._confirmar()
        return self.get_quote(quote_id)

    def send_quote(self, quote_id: int) -> sc.QuoteDetailOut:
        q, r = self._quote(quote_id, bloquear=True)
        if q.status == "draft":
            if not q.items:
                raise _conflicto("La cotización no tiene ítems.")
            if q.valid_until < hoy():
                raise _conflicto("La fecha de vigencia ya pasó.")
        q.sent_at = utcnow()
        self._mover(q, "sent", ADMIN)
        self._mover(r, "quoted", SYSTEM)
        self._confirmar()
        return self.get_quote(quote_id)

    def _vencer(self, q: Quote, r: WorkRequest) -> None:
        self._mover(q, "expired", SYSTEM)
        self._mover(r, "reviewing", SYSTEM)

    def _vencida(self, q: Quote) -> bool:
        return q.status == "sent" and q.valid_until < hoy()

    def decide_quote(self, quote_id: int, p: sc.QuoteDecisionIn) -> sc.QuoteDetailOut:
        if self.admin and p.decision == "approved":
            exigir_destino(self.db, self.user, "work-orders", editar=True)
        q, r = self._quote(quote_id, bloquear=True)
        if self._vencida(q):
            self._vencer(q, r)
            self._confirmar()
            raise _conflicto("La cotización venció. Hace falta una versión nueva.")
        # La fecha de decisión se escribe después: _mover valida antes de guardar.
        self._mover(q, p.decision, ADMIN if self.admin else CLIENT, p.note)
        q.decided_at, q.decided_by, q.decision_note = utcnow(), self.user.id, p.note
        if p.decision == "approved":
            self._mover(r, "converted", SYSTEM)
            self._mover(WorkOrder(organization_id=q.organization_id, quote_id=q.id, client_id=r.client_id,
                                  site_id=r.site_id, number=f"OT-{q.id:06d}"),
                        "pending_assignment", SYSTEM, nuevo=True)
        else:
            self._mover(r, "reviewing", SYSTEM)
        self._confirmar()
        return self.get_quote(quote_id)

    def new_version(self, quote_id: int) -> sc.QuoteDetailOut:
        """Copia en borrador. La aprobada ya tiene orden y no se reemplaza (R-04, R-06)."""
        q, r = self._quote(quote_id, bloquear=True)
        if self._vencida(q):
            self._vencer(q, r)
        if q.status not in ("sent", "expired", "rejected"):
            raise _conflicto("Esta cotización no admite una versión nueva.")
        abierta = self._abierta(r.id)
        if abierta is not None and abierta.id != q.id:
            raise _conflicto("Ya hay una cotización abierta.")
        datos = sc.QuoteIn(
            items=[sc.QuoteItemIn(kind=i.kind, description=i.description, quantity=i.quantity,
                                  unit_price=i.unit_price) for i in self._items(q.id)],
            valid_until=max(q.valid_until, hoy()), currency=q.currency, with_igv=q.tax > 0)
        if q.status in ("sent", "expired"):
            self._mover(q, "superseded", SYSTEM)
        if r.status == "quoted":
            self._mover(r, "reviewing", SYSTEM)
        if r.status != "reviewing":
            raise _conflicto("La solicitud ya no admite cotizaciones.")
        nueva = self._nueva(r, datos)
        self._confirmar()
        return self.get_quote(nueva.id)

    # ------------------------------------------------------------- órdenes

    def list_orders(self, estado: str | None, tecnico: int | None, proyecto: int | None = None) -> list[sc.WorkOrderOut]:
        stmt = self._ordenes()
        if proyecto is not None:
            visible = self._proyectos().where(Project.id == proyecto).with_only_columns(Project.id)
            stmt = stmt.where(WorkOrder.id.in_(
                select(WorkOrderProject.work_order_id).where(WorkOrderProject.project_id.in_(visible))))
        if estado:
            stmt = stmt.where(WorkOrder.status == estado)
        if tecnico is not None and self.admin:
            stmt = stmt.where(WorkOrder.assigned_to == tecnico)
        return [self._order_out(o) for o in self.db.scalars(stmt.order_by(WorkOrder.id.desc()).limit(500))]

    def get_order(self, order_id: int) -> sc.WorkOrderDetailOut | sc.WorkOrderTeamDetailOut:
        o = self._order(order_id)
        tipo = sc.WorkOrderDetailOut if self._es_cliente() else sc.WorkOrderTeamDetailOut
        return tipo(**self._order_out(o).model_dump(),
                    items=[sc.WorkOrderItemOut(**self._campos(i, sc.WorkOrderItemOut))
                           for i in self._items(o.quote_id)],
                    events=self._eventos(o))

    def list_order_projects(self, order_id: int) -> list[sc.WorkOrderProjectOut]:
        o = self._order(order_id)
        filas = self.db.scalars(self._proyectos().where(Project.id.in_(
            select(WorkOrderProject.project_id).where(WorkOrderProject.work_order_id == o.id)))
            .order_by(Project.name, Project.id))
        return [sc.WorkOrderProjectOut(id=x.id, name=x.name) for x in filas]

    def change_order_projects(self, order_id: int, p: sc.WorkOrderProjectsIn) -> list[sc.WorkOrderProjectOut]:
        o = self._order(order_id, bloquear=True)
        # Con su fila bloqueada, ni se borran ni cambian de línea hasta guardar.
        proyectos = {x.id: x for x in self.db.scalars(
            self._proyectos().where(Project.id.in_({*p.add, *p.remove})).order_by(Project.id)
            .with_for_update(read=True).execution_options(populate_existing=True))}
        if not set(p.add) <= set(proyectos):
            raise _no("Project")
        if any(proyectos[x].client_id != o.client_id for x in p.add):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "El proyecto no es del cliente de la orden.")
        # Todos, también los que no ve: el máximo es de la orden.
        actuales = {x.project_id: x for x in self.db.scalars(
            select(WorkOrderProject).where(WorkOrderProject.work_order_id == o.id)
            .execution_options(todas_las_lineas=True))}
        nuevos = sorted(set(p.add) - set(actuales))
        quitados = sorted(set(p.remove) & set(actuales) & set(proyectos))
        if nuevos and len(actuales) + len(nuevos) - len(quitados) > MAX_PROYECTOS:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                                f"Una orden abarca hasta {MAX_PROYECTOS} proyectos.")
        if nuevos or quitados:
            for x in quitados:
                self.db.delete(actuales[x])
            for x in nuevos:
                self.db.add(WorkOrderProject(organization_id=o.organization_id, work_order_id=o.id, project_id=x,
                                             created_by=self.user.id))
            self._auditoria.append(("work_order.projects_changed", "work_orders", str(o.id),
                                    json.dumps({"added": nuevos, "removed": quitados})))
            self._confirmar()
        return self.list_order_projects(order_id)

    def assign(self, order_id: int, p: sc.WorkOrderAssignIn) -> sc.WorkOrderTeamDetailOut:
        o = self._order(order_id, bloquear=True)
        tecnico = self.db.scalar(select(User).where(
            User.id == p.assigned_to, User.organization_id == self.user.organization_id))
        if tecnico is None:
            raise _no("User")
        if tecnico.role_code != RoleCode.COLLABORATOR or not tecnico.is_active or tecnico.status != UserStatus.ACTIVE:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Se asigna a un colaborador activo.")
        # Antes de tocar la orden: si el cambio no procede, no se guarda nada.
        if not can_transition("work_order", o.status, "assigned", ADMIN):
            raise _conflicto("Ese cambio no está permitido en el estado actual.")
        o.assigned_to = tecnico.id
        o.scheduled_for = p.scheduled_for
        self._mover(o, "assigned", ADMIN)
        self._confirmar()
        return self.get_order(order_id)

    def move_order(self, order_id: int, p: sc.WorkOrderStatusIn) -> sc.WorkOrderOut:
        o = self._order(order_id, bloquear=True)
        desde = o.status
        if self.admin:
            actor = ADMIN
        else:
            actor = CLIENT if self._es_cliente() else ASSIGNEE
        self._mover(o, p.status, actor, p.note, interna=p.internal and actor != CLIENT)
        ahora = utcnow()
        if p.status == "in_progress":
            if desde == "assigned":
                o.started_at = ahora
            elif desde == "completed":  # El cliente observa la entrega (R-12).
                o.completed_at = None
        elif p.status == "completed":
            o.completed_at = ahora
            # Interna: queda en el historial del equipo y no en el dato que ve el cliente.
            o.completion_note = None if p.internal else p.note
        elif p.status == "accepted":
            o.accepted_at = ahora
        elif p.status == "closed":
            o.closed_at = ahora
        self._confirmar()
        return self.get_order(order_id)

    # -------------------------------------------------------------- salida

    def _es_cliente(self) -> bool:
        return self.user.role == RoleCode.CLIENT.value

    @staticmethod
    def _campos(obj, esquema) -> dict:
        return {k: getattr(obj, k) for k in esquema.model_fields}

    def _items(self, quote_id: int) -> list[QuoteItem]:
        return list(self.db.scalars(select(QuoteItem).where(QuoteItem.quote_id == quote_id).order_by(QuoteItem.id)))

    def _eventos(self, obj) -> list[sc.WorkEventOut]:
        columna = getattr(WorkEvent, _COLUMNA[type(obj)])
        stmt = select(WorkEvent).where(columna == obj.id,
                                       WorkEvent.organization_id == self.user.organization_id)
        if self._es_cliente() and isinstance(obj, Quote):
            stmt = stmt.where(WorkEvent.to_status != "draft")
        return [sc.WorkEventOut(from_status=e.from_status, to_status=e.to_status, created_at=e.created_at,
                                note=None if e.internal and self._es_cliente() else e.note)
                for e in self.db.scalars(stmt.order_by(WorkEvent.id))]

    def _quote_out(self, q: Quote) -> sc.QuoteOut:
        campos = [k for k in sc.QuoteOut.model_fields if k not in ("status", "work_order_id")]
        return sc.QuoteOut(
            **{k: getattr(q, k) for k in campos},
            status="expired" if self._vencida(q) else q.status,
            work_order_id=self.db.scalar(select(WorkOrder.id).where(WorkOrder.quote_id == q.id)))

    def _order_out(self, o: WorkOrder) -> sc.WorkOrderOut | sc.WorkOrderTeamOut:
        sitio = self.db.get(ClientSite, o.site_id) if o.site_id else None
        quote = self.db.get(Quote, o.quote_id)
        solicitud = self.db.get(WorkRequest, quote.request_id)
        base = {
            **{k: getattr(o, k) for k in ("id", "number", "status", "client_id", "scheduled_for", "started_at",
                                          "completed_at", "accepted_at", "closed_at", "completion_note")},
            "client_name": self.db.get(Client, o.client_id).company_name,
            "site_name": sitio.name if sitio else None,
            "site_address": sitio.address if sitio else None,
            "title": solicitud.title,
        }
        if self._es_cliente():
            return sc.WorkOrderOut(**base)
        contacto = self.db.scalar(select(ClientContact).where(ClientContact.client_id == o.client_id)
                                  .order_by(ClientContact.is_primary.desc(), ClientContact.id).limit(1))
        tecnico = self.db.get(User, o.assigned_to) if o.assigned_to else None
        return sc.WorkOrderTeamOut(
            **base, line_id=solicitud.line_id, assigned_to=o.assigned_to, assignee_name=tecnico.full_name if tecnico else None,
            contact_name=contacto.name if contacto else None, contact_phone=contacto.phone if contacto else None)

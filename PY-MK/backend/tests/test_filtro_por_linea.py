"""Cada admin ve solo lo de sus líneas, montos incluidos."""

from __future__ import annotations

import itertools
import re
from datetime import date, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import aliased

import app.db.models as m
from app.common import filtro_lineas as fl
from app.core.security import create_access_token
from app.db.base import Base
from app.db.models.audit import Audit
from app.db.models.business_line import BusinessLine, ClientLine, UserLine
from app.db.models.client import Client
from app.db.models.client_contact import ClientContact
from app.db.models.client_profile import ClientProfile
from app.db.models.client_site import ClientSite
from app.db.models.collaborator_profile import CollaboratorProfile
from app.db.models.device import Device
from app.db.models.enums import RoleCode, TicketPriority, UserStatus
from app.db.models.integration import Integration
from app.db.models.lead import Lead
from app.db.models.organization import Organization
from app.db.models.payment_milestone import PaymentMilestone
from app.db.models.project import Project
from app.db.models.role import Role
from app.db.models.security_review import SecurityReview
from app.db.models.support_ticket import SupportTicket
from app.db.models.user import User
from app.db.models.work_order import Quote, WorkOrder, WorkRequest
from app.main import app
from tests.conftest import API, TestingSession

pytestmark = pytest.mark.usefixtures("seed_data")


def _usuario(db, org, rol, nombre="x"):
    fila = db.query(Role).filter_by(code=rol.value).first()
    if fila is None:
        fila = Role(code=rol.value, name=rol.value)
        db.add(fila)
        db.flush()
    u = User(organization_id=org, role_id=fila.id, role_code=rol, full_name=nombre, password_hash="x",
             email=f"f-{uuid4().hex[:10]}@ninjasec.local", status=UserStatus.ACTIVE, is_active=True)
    db.add(u)
    db.flush()
    return u


def _h(u):
    return {"Authorization": f"Bearer {create_access_token(u.email, extra={'role': u.role_code.value})}"}


def _mundo(db, org, linea, marca, quien):
    """Un cliente con un poco de todo, cada texto con su marca."""
    x = uuid4().hex[:6]
    c = Client(organization_id=org, company_name=f"{marca} empresa {x}")
    db.add(c)
    db.flush()
    if linea:
        db.add(ClientLine(client_id=c.id, line_id=linea))
    cu = _usuario(db, org, RoleCode.CLIENT, f"{marca} contacto")
    db.add(ClientProfile(client_id=c.id, user_id=cu.id))
    p = Project(organization_id=org, client_id=c.id, name=f"{marca} proyecto", line_id=linea)
    le = Lead(organization_id=org, contact_name=f"{marca} posible", email="a@b.pe", line_id=linea)
    w = WorkRequest(organization_id=org, client_id=c.id, requested_by=cu.id, title=f"{marca} solicitud", line_id=linea)
    t = SupportTicket(organization_id=org, client_id=c.id, title=f"{marca} ticket", category="otro",
                      priority=TicketPriority.MEDIUM, line_id=linea)
    db.add_all([p, le, w, t])
    db.flush()
    q = Quote(organization_id=org, request_id=w.id, number=f"Q{x}", valid_until=date(2030, 1, 1))
    pago = PaymentMilestone(organization_id=org, project_id=p.id, title=f"{marca} pago", amount=1234)
    s = ClientSite(client_id=c.id, name=f"{marca} sede")
    k = ClientContact(client_id=c.id, name=f"{marca} persona")
    i = Integration(organization_id=org, client_id=c.id, connector_type="x", name=f"{marca} integracion", base_url="http://x")
    db.add_all([q, pago, s, k, i])
    db.flush()
    o = WorkOrder(organization_id=org, quote_id=q.id, client_id=c.id, number=f"O{x}")
    d = Device(hostname=f"{marca} equipo", site_id=s.id)
    r = SecurityReview(organization_id=org, client_id=c.id, integration_id=i.id)
    a = Audit(organization_id=org, client_id=c.id, code=f"A{x}", title=f"{marca} auditoria", framework="ISO", audit_type="x",
              lead_auditor_id=quien)
    db.add_all([o, d, r, a])
    db.flush()
    return SimpleNamespace(cliente=c.id, proyecto=p.id, lead=le.id, solicitud=w.id, ticket=t.id, cotizacion=q.id,
                           pago=pago.id, sede=s.id, contacto=k.id, integracion=i.id, orden=o.id, equipo=d.id,
                           revision=r.id, auditoria=a.id, usuario=cu.id)


@pytest.fixture
def e(db):
    x = uuid4().hex[:8]
    o = Organization(name=f"F {x}", slug=f"f-{x}")
    db.add(o)
    db.flush()
    sec, dev, apagada = (BusinessLine(organization_id=o.id, code=f"{n}-{x}", name=n, family=f, is_active=act)
                         for n, f, act in (("sec", "sec", True), ("dev", "dev", True), ("off", None, False)))
    db.add_all([sec, dev, apagada])
    db.flush()
    sup, a_sec, a_dev, a_todo, a_nada = (_usuario(db, o.id, r, n) for r, n in (
        (RoleCode.SUPER_ADMIN, "jefe"), (RoleCode.ADMIN, "OCULTO admin sec"), (RoleCode.ADMIN, "dev"),
        (RoleCode.ADMIN, "todo"), (RoleCode.ADMIN, "nada")))
    db.add_all([UserLine(user_id=u.id, line_id=z.id) for u, z in (
        (a_sec, sec), (a_dev, dev), (a_todo, sec), (a_todo, dev), (a_dev, apagada))])
    colab = _usuario(db, o.id, RoleCode.COLLABORATOR, "OCULTO colaborador")
    db.add_all([UserLine(user_id=colab.id, line_id=sec.id), CollaboratorProfile(user_id=colab.id)])
    n = SimpleNamespace(org=o.id, sec=sec.id, dev=dev.id, off=apagada.id, colab=colab.id, jefe=sup.id,
                        m_sec=_mundo(db, o.id, sec.id, "OCULTO", sup.id), m_dev=_mundo(db, o.id, dev.id, "PROPIO", sup.id),
                        m_sin=_mundo(db, o.id, None, "OCULTO", sup.id),
                        h={"sup": _h(sup), "sec": _h(a_sec), "dev": _h(a_dev), "todo": _h(a_todo), "nada": _h(a_nada)},
                        u={"sup": sup, "sec": a_sec, "dev": a_dev, "todo": a_todo, "nada": a_nada})
    db.commit()
    return n


@pytest.fixture
def sesion(e):
    """Sesión limitada a un admin, sin pasar por HTTP."""
    abiertas = []

    def abrir(quien):
        s = TestingSession()
        u = e.u[quien]
        fl.aplicar(s, SimpleNamespace(id=u.id, organization_id=e.org, role=u.role_code.value))
        abiertas.append(s)
        return s

    yield abrir
    for s in abiertas:
        s.rollback()
        s.close()


def _ids(c, ruta, h):
    r = c.get(API + ruta, headers=h)
    assert r.status_code == 200, r.text
    return {x["id"] for x in r.json()}


# --------------------------------------------------------------- estructura


def test_toda_tabla_tiene_exactamente_una_regla():
    grupos = [fl.CON_LINEA, frozenset(fl.POR_PADRE), fl.POR_PERSONA, fl.ESPECIALES, fl.SOLO_TODO, fl.LIBRES]
    assert sum(map(len, grupos)) == len(frozenset().union(*grupos)), "una tabla está en dos grupos"
    assert frozenset().union(*grupos) == frozenset(Base.metadata.tables)
    assert fl._SEC <= frozenset().union(*grupos)
    assert m  # registra todos los modelos


def test_cada_regla_compila(sesion):
    s = sesion("dev")
    for mp in Base.registry.mappers:
        s.execute(select(mp.class_).limit(1)).all()


# ------------------------------------------------------------------- quién ve qué

LISTAS = (("/projects/", "proyecto"), ("/clients/", "cliente"), ("/leads/", "lead"), ("/support-tickets/", "ticket"))


@pytest.mark.parametrize(("ruta", "que"), LISTAS)
def test_listados(http_client, e, ruta, que):
    s, d, n = (getattr(x, que) for x in (e.m_sec, e.m_dev, e.m_sin))
    for quien, esperado in (("sup", {s, d, n}), ("todo", {s, d, n}), ("sec", {s}), ("dev", {d}), ("nada", set())):
        assert _ids(http_client, ruta, e.h[quien]) == esperado, quien


def test_la_oficina_virtual_respeta_la_linea(http_client, e):
    """Un admin de Dev no averigua por la oficina quién trabaja en Sec.

    Tentaba enseñar la planta entera —se ve mejor llena—, pero sería la única
    pantalla por la que se filtra el personal de otra línea. Se comprueban las
    dos mitades: que al de Dev no se lo enseñan y que al que lo ve todo sí,
    porque si no la primera mitad no demostraría nada.
    """
    def nombres(quien: str) -> set[str]:
        r = http_client.get(API + "/office", headers=e.h[quien])
        assert r.status_code == 200, r.text
        return {p["full_name"] for p in r.json()["people"]}

    assert not any("OCULTO" in n for n in nombres("dev")), "la oficina enseña otra línea"
    assert any("OCULTO" in n for n in nombres("sup")), "al super_admin sí se lo enseñan"


def test_varias_lineas_se_suman(db, http_client, e):
    tercera = BusinessLine(organization_id=e.org, code=f"t{uuid4().hex[:6]}", name="t", family="dev")
    db.add(tercera)
    db.commit()
    # «todo» ya no las tiene todas: pierde lo que no tiene línea.
    assert _ids(http_client, "/projects/", e.h["todo"]) == {e.m_sec.proyecto, e.m_dev.proyecto}


def test_linea_apagada_no_da_acceso(db, http_client, e):
    db.get(Project, e.m_sec.proyecto).line_id = e.off
    db.commit()
    assert _ids(http_client, "/projects/", e.h["dev"]) == {e.m_dev.proyecto}


def test_sin_lineas_activas_no_se_filtra(db, http_client, e):
    for z in db.scalars(select(BusinessLine).where(BusinessLine.organization_id == e.org)):
        z.is_active = False
    db.commit()
    assert len(_ids(http_client, "/projects/", e.h["nada"])) == 3


def test_cambiar_la_linea_surte_efecto_en_la_siguiente_peticion(http_client, e):
    r = http_client.put(f"{API}/business-lines/classification/project/{e.m_sec.proyecto}",
                        json={"line_ids": [e.dev]}, headers=e.h["sup"])
    assert r.status_code == 200
    assert e.m_sec.proyecto in _ids(http_client, "/projects/", e.h["dev"])
    assert e.m_sec.proyecto not in _ids(http_client, "/projects/", e.h["sec"])


# ------------------------------------------------------------------ cliente compartido


def test_cliente_compartido_cada_uno_ve_su_parte(db, http_client, e):
    db.add(ClientLine(client_id=e.m_sec.cliente, line_id=e.dev))
    db.commit()
    assert e.m_sec.cliente in _ids(http_client, "/clients/", e.h["dev"])
    assert e.m_sec.proyecto not in _ids(http_client, "/projects/", e.h["dev"])
    assert e.m_sec.ticket not in _ids(http_client, "/support-tickets/", e.h["dev"])


def test_lo_de_seguridad_no_lo_ve_quien_solo_es_dev(db, sesion, e):
    db.add(ClientLine(client_id=e.m_sec.cliente, line_id=e.dev))
    db.commit()
    for modelo in (SecurityReview, Audit, Integration, Device):
        assert sesion("dev").scalars(select(modelo.id)).all() == [], modelo
    assert set(sesion("sec").scalars(select(SecurityReview.id))) == {e.m_sec.revision}
    assert set(sesion("sec").scalars(select(Device.id))) == {e.m_sec.equipo}


def test_un_proyecto_de_la_linea_ensena_a_su_cliente(db, http_client, e):
    db.add(Project(organization_id=e.org, client_id=e.m_sin.cliente, name="n", line_id=e.dev))
    db.commit()
    assert e.m_sin.cliente in _ids(http_client, "/clients/", e.h["dev"])


# --------------------------------------------------------------- formas de consultar


def test_formas_de_consulta(sesion, e):
    s = sesion("dev")
    assert s.get(Project, e.m_sec.proyecto) is None and s.get(Project, e.m_dev.proyecto) is not None
    assert s.scalar(select(func.count()).select_from(Project).where(Project.organization_id == e.org)) == 1
    assert s.scalar(select(func.count(Project.id)).where(Project.organization_id == e.org)) == 1
    otro = aliased(Project)
    assert s.scalars(select(otro.id).where(otro.organization_id == e.org)).all() == [e.m_dev.proyecto]
    dentro = select(Project.id).where(Project.organization_id == e.org)
    assert s.scalars(select(Client.id).where(Client.id.in_(select(Project.client_id).where(
        Project.id.in_(dentro))))).all() == [e.m_dev.cliente]
    assert s.query(Project).filter_by(organization_id=e.org).count() == 1
    assert {x.id for x in s.get(Client, e.m_dev.cliente).projects} == {e.m_dev.proyecto}
    assert set(s.scalars(select(Quote.id))) == {e.m_dev.cotizacion}
    assert set(s.scalars(select(WorkOrder.id))) == {e.m_dev.orden}
    assert set(s.scalars(select(PaymentMilestone.amount))) and set(s.scalars(select(PaymentMilestone.id))) == {e.m_dev.pago}
    assert s.scalar(select(func.sum(PaymentMilestone.amount)).where(PaymentMilestone.organization_id == e.org)) == 1234
    todas = select(Project.id).where(Project.organization_id == e.org).execution_options(todas_las_lineas=True)
    assert len(s.scalars(todas).all()) == 3


def test_relacion_de_un_cliente_compartido(db, sesion, e):
    db.add_all([ClientLine(client_id=e.m_sec.cliente, line_id=e.dev)])
    db.commit()
    assert sesion("dev").get(Client, e.m_sec.cliente).projects == []


def test_escritura_masiva_no_sale_de_la_linea(sesion, e):
    s = sesion("dev")
    r = s.execute(update(Project).where(Project.organization_id == e.org).values(name="z")
                  .execution_options(synchronize_session=False))
    assert r.rowcount == 1
    r = s.execute(delete(PaymentMilestone).where(PaymentMilestone.organization_id == e.org)
                  .execution_options(synchronize_session=False))
    assert r.rowcount == 1


# ---------------------------------------------------------------------- barrida


def test_barrida_de_todas_las_rutas_get(http_client, e):
    """Ninguna respuesta a un admin Dev contiene nada de la otra línea ni de lo sin línea."""
    ocultos = sorted({v for w in (e.m_sec, e.m_sin) for v in vars(w).values()})
    vistas = {"dev": 0, "sup": 0}
    fugas = []
    for ruta, metodos in app.openapi()["paths"].items():
        if "get" not in metodos:
            continue
        parametros = re.findall(r"{(\w+)}", ruta)
        if len(parametros) > 1:
            continue  # El primero ya es el padre y responde 404.
        for valor in (ocultos if parametros else [None]):
            url = re.sub(r"{\w+}", str(valor), ruta)
            for quien in vistas:
                r = http_client.get(url, headers=e.h[quien])
                if r.status_code == 200 and "OCULTO" in r.text:
                    vistas[quien] += 1
                    if quien == "dev":
                        fugas.append(url)
    assert fugas == []
    # La barrida sirve de algo: al super_admin sí se lo enseñan muchas rutas.
    assert vistas["sup"] > 25


@pytest.mark.parametrize(("metodo", "ruta", "que"), [
    ("get", "/projects/{}", "proyecto"), ("put", "/projects/{}", "proyecto"), ("delete", "/projects/{}", "proyecto"),
    ("get", "/clients/{}", "cliente"), ("put", "/clients/{}", "cliente"), ("delete", "/clients/{}", "cliente"),
    ("put", "/leads/{}", "lead"), ("patch", "/leads/{}", "lead"), ("get", "/support-tickets/{}", "ticket"),
    ("get", "/security-reviews/{}", "revision"), ("get", "/devices/{}", "equipo"),
])
def test_lo_ajeno_por_id_responde_404(http_client, e, metodo, ruta, que):
    for mundo in (e.m_sec, e.m_sin):
        extra = {"json": {"status": "NEW"}} if metodo in ("put", "patch") else {}
        r = getattr(http_client, metodo)(API + ruta.format(getattr(mundo, que)), headers=e.h["dev"], **extra)
        assert r.status_code == 404, r.text


# -------------------------------------------------------------------- personas


def test_usuarios_visibles(http_client, e):
    assert _ids(http_client, "/users/", e.h["dev"]) == {e.u["dev"].id, e.u["todo"].id, e.m_dev.usuario}
    assert e.colab in _ids(http_client, "/users/", e.h["sec"])
    assert len(_ids(http_client, "/users/", e.h["todo"])) == len(_ids(http_client, "/users/", e.h["sup"])) == 9


def test_no_edita_a_quien_no_ve(http_client, e):
    r = http_client.put(f"{API}/users/{e.colab}", json={"full_name": "z"}, headers=e.h["dev"])
    assert r.status_code == 404
    assert http_client.put(f"{API}/users/{e.colab}", json={"full_name": "z"}, headers=e.h["sec"]).status_code == 200


def test_el_colaborador_que_crea_es_de_sus_lineas(db, http_client, e):
    for quien, lineas in (("dev", [e.dev, ]), ("todo", []), ("sup", [])):
        r = http_client.post(f"{API}/users/", headers=e.h[quien], json={
            "organization_id": e.org, "role_code": "collaborator", "full_name": "n", "password": "Clave-larga-1",
            "email": f"n{uuid4().hex[:8]}@ninjasec.local"})
        assert r.status_code == 201, r.text
        assert list(db.scalars(select(UserLine.line_id).where(UserLine.user_id == r.json()["id"]))) == lineas


def test_datos_de_personas(db, http_client, sesion, e):
    assert sesion("dev").scalars(select(CollaboratorProfile.user_id)).all() == []
    assert sesion("sec").scalars(select(CollaboratorProfile.user_id)).all() == [e.colab]
    for ruta in ("/growth/team", "/user-certifications/matrix"):
        assert "OCULTO" not in http_client.get(API + ruta, headers=e.h["dev"]).text
        assert "OCULTO colaborador" in http_client.get(API + ruta, headers=e.h["sec"]).text
    # 404 a quien no lo ve; a quien lo ve, 409 porque aún no cumple los requisitos.
    for quien, codigo in (("dev", 404), ("sec", 409)):
        r = http_client.post(f"{API}/growth/team/{e.colab}/promote", json={"note": "nota de prueba"}, headers=e.h[quien])
        assert r.status_code == codigo, r.text


def test_alertas_en_vivo(db, http_client, e, monkeypatch):
    from app.modules.alerts.routers import router as alertas

    monkeypatch.setattr(alertas, "SessionLocal", TestingSession)
    for mundo in (e.m_sec, e.m_dev):
        db.get(SupportTicket, mundo.ticket).opened_at = datetime(2026, 1, 1)
    db.commit()
    for quien, ve_oculto in (("dev", False), ("sup", True)):
        with http_client.websocket_connect(f"{API}/alerts/ws") as ws:
            ws.send_json({"type": "auth", "token": e.h[quien]["Authorization"].split()[1]})
            texto = str(ws.receive_json())
        assert "PROPIO" in texto and ("OCULTO" in texto) is ve_oculto, quien


def test_auditoria_solo_la_propia(db, http_client, e):
    http_client.put(f"{API}/business-lines/classification/lead/{e.m_sec.lead}", json={"line_ids": []}, headers=e.h["sup"])
    http_client.put(f"{API}/users/{e.colab}", json={"full_name": "z"}, headers=e.h["sec"])
    r = http_client.get(f"{API}/audit-logs/", headers=e.h["sec"]).json()
    assert {x["user_id"] for x in r} == {e.u["sec"].id}
    assert {x["user_id"] for x in http_client.get(f"{API}/audit-logs/", headers=e.h["sup"]).json()} >= {e.jefe, e.u["sec"].id}


def test_alcance_que_ve_el_super_admin(http_client, e):
    r = http_client.get(f"{API}/business-lines/access/{e.u['dev'].id}/clients", headers=e.h["sup"]).json()
    assert not r["all_clients"] and [(x["id"], x["reasons"]) for x in r["clients"]] == [(e.m_dev.cliente, ["linea"])]
    assert http_client.get(f"{API}/business-lines/access/{e.u['todo'].id}/clients", headers=e.h["sup"]).json()["all_clients"]


# --------------------------------------------------------------------- crear


def _cliente(c, e, quien):
    return c.post(f"{API}/clients/", headers=e.h[quien], json={
        "organization_id": e.org, "company_name": f"Nueva {uuid4().hex[:6]}"})


def test_el_cliente_que_crea_es_de_sus_lineas(db, http_client, e):
    r = _cliente(http_client, e, "dev")
    assert r.status_code == 201, r.text
    assert list(db.scalars(select(ClientLine.line_id).where(ClientLine.client_id == r.json()["id"]))) == [e.dev]
    assert r.json()["id"] in _ids(http_client, "/clients/", e.h["dev"])
    sin = _cliente(http_client, e, "sup").json()["id"]
    assert list(db.scalars(select(ClientLine.line_id).where(ClientLine.client_id == sin))) == []


def test_sin_lineas_no_crea(http_client, e):
    assert _cliente(http_client, e, "nada").status_code == 403


def test_linea_al_crear(db, sesion, e):
    """Servicio, luego cliente de una sola línea, luego la de quien crea."""
    sup, dev = sesion("sup"), sesion("dev")
    servicio = m.Service(organization_id=e.org, title="s", slug=uuid4().hex[:8], line_id=e.sec)
    db.add(servicio)
    db.commit()

    def linea(s, **k):
        p = Project(organization_id=e.org, name="n", **k)
        s.add(p)
        s.flush()
        puesta = p.line_id
        s.rollback()  # SQLite admite un solo escritor.
        return puesta

    assert linea(sup, client_id=e.m_dev.cliente, service_id=servicio.id) == e.sec
    assert linea(sup, client_id=e.m_dev.cliente) == e.dev
    assert linea(sup, client_id=e.m_sin.cliente) is None
    assert linea(sup) is None
    assert linea(sup, line_id=e.sec, client_id=e.m_dev.cliente) == e.sec
    # Un admin Dev no crea en Sec aunque el servicio lo sea.
    assert linea(dev, client_id=e.m_dev.cliente, service_id=servicio.id) == e.dev
    assert linea(dev) == e.dev


def test_lo_que_pide_el_cliente_hereda_su_linea(db, e):
    t = SupportTicket(organization_id=e.org, client_id=e.m_dev.cliente, title="t", category="otro", priority=TicketPriority.LOW)
    db.add(t)
    db.add(ClientLine(client_id=e.m_sec.cliente, line_id=e.dev))
    db.flush()
    compartido = SupportTicket(organization_id=e.org, client_id=e.m_sec.cliente, title="t", category="otro",
                               priority=TicketPriority.LOW)
    db.add(compartido)
    db.commit()
    assert t.line_id == e.dev and compartido.line_id is None


def test_no_usa_el_cliente_de_otra_linea(http_client, e):
    r = http_client.put(f"{API}/projects/{e.m_dev.proyecto}/client", json={"client_id": e.m_sec.cliente}, headers=e.h["dev"])
    assert r.status_code == 404


def test_el_correlativo_de_auditoria_cuenta_todas(db, sesion, e):
    from app.modules.audits.services.audit_service import AuditManagementService

    def codigo(quien):
        u = e.u[quien]
        return AuditManagementService(sesion(quien), SimpleNamespace(id=u.id, organization_id=e.org, role=u.role_code.value))._next_code()

    assert codigo("dev") == codigo("sup")


# ------------------------------------------------------------------ otros roles


def test_cliente_y_colaborador_no_cambian(db, http_client, e):
    cliente = db.get(User, e.m_sin.usuario)
    assert _ids(http_client, "/projects/", _h(cliente)) == {e.m_sin.proyecto}
    db.add(m.ProjectMember(project_id=e.m_dev.proyecto, user_id=e.colab))
    db.commit()
    assert _ids(http_client, "/projects/", _h(db.get(User, e.colab))) == {e.m_dev.proyecto}


def test_el_limite_no_pasa_de_una_peticion_a_otra(http_client, e):
    for quien, n in itertools.islice(itertools.cycle((("dev", 1), ("sup", 3))), 6):
        assert len(_ids(http_client, "/projects/", e.h[quien])) == n

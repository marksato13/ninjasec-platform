"""Una orden de trabajo puede abarcar varios proyectos de su cliente."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.models.audit_log import AuditLog
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.work_order import Quote, WorkOrder, WorkRequest
from app.db.models.work_order_project import WorkOrderProject
from tests.conftest import API
from tests.work_orders_util import Caso

pytestmark = pytest.mark.usefixtures("seed_data")


def _proyecto(c, nombre, cliente=None, linea=None):
    p = Project(organization_id=c.org, client_id=cliente.id if cliente else None, name=nombre, line_id=linea)
    c.db.add(p)
    c.db.commit()
    return p.id


def _cambiar(c, oid, poner=(), quitar=(), quien=None):
    return c.h.patch(f"{API}/work-orders/{oid}/projects", json={"add": list(poner), "remove": list(quitar)},
                     headers=quien or c.admin)


def _poner(c, oid, ids, quien=None):
    return _cambiar(c, oid, ids, quien=quien)


def _ver(c, oid, quien):
    r = c.get(f"/work-orders/{oid}/projects", quien)
    assert r.status_code == 200, r.text
    return [x["id"] for x in r.json()]


@pytest.fixture
def c(db, http_client):
    return Caso(db, http_client)


def test_se_ponen_varios_se_cambian_y_queda_auditado(db, c):
    oid = c.orden()
    a, b, x = (_proyecto(c, n, c.cliente) for n in ("A", "B", "C"))
    assert _ver(c, oid, c.admin) == []
    r = _poner(c, oid, [b, a, a])
    assert r.status_code == 200 and r.json() == [{"id": a, "name": "A"}, {"id": b, "name": "B"}]
    assert [y["id"] for y in _cambiar(c, oid, [x], [b]).json()] == [a, x]
    _cambiar(c, oid, [x, a], [b])
    notas = db.scalars(select(AuditLog.metadata_json).where(
        AuditLog.organization_id == c.org, AuditLog.action == "work_order.projects_changed").order_by(AuditLog.id)).all()
    assert notas == [f'{{"added": [{a}, {b}], "removed": []}}', f'{{"added": [{x}], "removed": [{b}]}}']
    assert _cambiar(c, oid, quitar=[a, x]).json() == []
    assert _cambiar(c, oid, [a], [a]).status_code == 422


def test_dos_guardados_no_se_pisan(c):
    """Cada persona manda solo lo que cambió, aunque su pantalla esté vieja."""
    oid = c.orden()
    a, b, x = (_proyecto(c, n, c.cliente) for n in ("A", "B", "C"))
    _poner(c, oid, [a])
    _cambiar(c, oid, [b])
    _cambiar(c, oid, [x])
    assert _ver(c, oid, c.admin) == [a, b, x]


def test_el_maximo_es_de_la_orden(c, monkeypatch):
    monkeypatch.setattr("app.modules.work_orders.services.work_order_service.MAX_PROYECTOS", 2)
    oid = c.orden()
    a, b, x = (_proyecto(c, n, c.cliente) for n in ("A", "B", "C"))
    assert _poner(c, oid, [a, b]).status_code == 200
    assert _poner(c, oid, [x]).status_code == 422
    assert _cambiar(c, oid, [x], [a]).status_code == 200


def test_dos_ordenes_comparten_proyecto_y_se_listan_desde_el(c):
    uno, dos, _ = c.orden(), c.orden(), c.orden()
    a = _proyecto(c, "A", c.cliente)
    _poner(c, uno, [a])
    _poner(c, dos, [a])
    for quien in (c.admin, c.cli):
        assert sorted(o["id"] for o in c.get(f"/work-orders?project_id={a}", quien).json()) == sorted([uno, dos])
    assert c.get(f"/work-orders?project_id={a}", c.cli_otro).json() == []


def test_solo_proyectos_del_cliente_de_la_orden(c):
    oid = c.orden()
    a, otro, suelto = _proyecto(c, "A", c.cliente), _proyecto(c, "O", c.otro), _proyecto(c, "S")
    for malo in (otro, suelto):
        assert _poner(c, oid, [a, malo]).status_code == 422
    assert _poner(c, oid, [a, 999_999]).status_code == 404
    assert _ver(c, oid, c.admin) == []


def test_otra_organizacion_recibe_404(db, http_client, c):
    ajeno = Caso(db, http_client)
    oid, suyo = c.orden(), _proyecto(c, "A", c.cliente)
    _poner(c, oid, [suyo])
    for quien in (ajeno.admin, ajeno.cli, ajeno.tec, c.cli_otro, c.tec):
        assert c.get(f"/work-orders/{oid}/projects", quien).status_code == 404
        assert c.get(f"/work-orders?project_id={suyo}", quien).json() == []
    assert _cambiar(c, oid, quitar=[suyo], quien=ajeno.admin).status_code == 404
    assert _poner(c, oid, [_proyecto(ajeno, "X", ajeno.cliente)]).status_code == 404
    assert _ver(c, oid, c.admin) == [suyo]


def test_solo_la_administracion_los_cambia(c):
    oid, a = c.asignada(), _proyecto(c, "A", c.cliente)
    for quien in (c.cli, c.tec):
        assert _poner(c, oid, [a], quien).status_code == 403


def test_el_tecnico_ve_los_proyectos_en_que_esta(db, c):
    oid = c.asignada()
    a, b = _proyecto(c, "A", c.cliente), _proyecto(c, "B", c.cliente)
    _poner(c, oid, [a, b])
    db.add(ProjectMember(project_id=a, user_id=c.tec_u.id))
    db.commit()
    assert _ver(c, oid, c.tec) == [a]
    assert [o["id"] for o in c.get(f"/work-orders?project_id={a}", c.tec).json()] == [oid]
    assert c.get(f"/work-orders?project_id={b}", c.tec).json() == []
    assert _ver(c, oid, c.cli) == [a, b]


def test_un_proyecto_con_ordenes_no_se_borra(c):
    oid, a = c.orden(), _proyecto(c, "A", c.cliente)
    _poner(c, oid, [a])
    r = c.h.delete(f"{API}/projects/{a}", headers=c.admin)
    assert r.status_code == 409 and "órdenes de trabajo" in r.json()["detail"]


def test_un_admin_de_una_linea_no_toca_los_enlaces_que_no_ve(db, c):
    oid = c.orden()  # Antes de que haya líneas: después, sin ninguna no ve nada.
    sec, dev = (BusinessLine(organization_id=c.org, code=f"{n}-{c.org}", name=n, family=n, is_active=True)
                for n in ("sec", "dev"))
    db.add_all([sec, dev])
    db.commit()
    sec_id, dev_id = sec.id, dev.id
    a, oculto = _proyecto(c, "A", c.cliente, dev_id), _proyecto(c, "Oculto", c.cliente, sec_id)
    solicitud = db.scalar(select(WorkRequest).join(Quote, Quote.request_id == WorkRequest.id)
                          .join(WorkOrder, WorkOrder.quote_id == Quote.id).where(WorkOrder.id == oid))
    solicitud.line_id = dev_id
    db.add_all([WorkOrderProject(organization_id=c.org, work_order_id=oid, project_id=x) for x in (a, oculto)])
    db.add(UserLine(user_id=c.admin_u.id, line_id=dev_id))
    db.commit()
    assert _ver(c, oid, c.admin) == [a]
    assert _poner(c, oid, [a, oculto]).status_code == 404
    assert _cambiar(c, oid, quitar=[a, oculto]).json() == []
    quedan = db.scalars(select(WorkOrderProject.project_id).where(WorkOrderProject.work_order_id == oid)
                        .execution_options(todas_las_lineas=True)).all()
    assert quedan == [oculto]
    assert c.get(f"/work-orders?project_id={oculto}", c.admin).json() == []

"""Verifica Equipos 12-P-11 por HTTP y con PostgreSQL desechable."""

import os
from secrets import token_urlsafe
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import time

from fastapi.testclient import TestClient
from sqlalchemy import event, func, select
from sqlalchemy.engine import make_url

url = make_url(os.environ["DATABASE_URL"])
assert os.environ["APP_ENV"] == "testing"
assert (url.host, url.port, url.database, url.username) == ("127.0.0.1", 55433, "verify_12p11", "pilot")
assert not os.path.exists(".env")

from app.db.session import engine, SessionLocal
from app.main import app
from app.core.security import hash_password
from app.db.models.audit_log import AuditLog
from app.db.models.client import Client
from app.db.models.business_line import BusinessLine, UserLine
from app.db.models.enums import RoleCode, TicketPriority, UserStatus
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from app.db.models.project_task import ProjectTask
from app.db.models.role import Role
from app.db.models.support_ticket import SupportTicket, SupportTicketEvent
from app.db.models.user import User

with engine.connect() as conn:
    assert conn.exec_driver_sql("select current_database()").scalar() == "verify_12p11"
    assert conn.exec_driver_sql("select count(*) from pg_tables where schemaname='public'").scalar() == 0
    print("POSTGRESQL", conn.exec_driver_sql("show server_version").scalar())
from alembic import command
from alembic.config import Config

command.upgrade(Config('alembic.ini'), 'head')
password = token_urlsafe(18)

with SessionLocal() as db:
    def add(row):
        db.add(row)
        db.flush()
        return row.id
    org = [add(Organization(name=f"Organizacion {x}", slug=f"test-{x}")) for x in ("a", "b")]
    roles = {r: add(Role(code=r.value, name=r.value)) for r in (RoleCode.ADMIN, RoleCode.COLLABORATOR)}
    def person(name, organization, role):
        return add(User(organization_id=organization, role_id=roles[role],
                        role_code=role, full_name=name, email=f"{name}@example.com",
                        password_hash=hash_password(password), status=UserStatus.ACTIVE, is_active=True))
    person("admin-a", org[0], RoleCode.ADMIN)
    person("admin-b", org[1], RoleCode.ADMIN)
    alice = person("member-a", org[0], RoleCode.COLLABORATOR)
    bob = person("member-b", org[0], RoleCode.COLLABORATOR)
    foreign = person("member-foreign", org[1], RoleCode.COLLABORATOR)
    clients = [add(Client(organization_id=o, company_name=f"Cliente {i}")) for i,o in enumerate(org)]
    projects = [add(Project(organization_id=o, client_id=c, name=f"Proyecto {i}")) for i,(o,c) in enumerate(zip(org, clients))]
    def ticket(name, i, state):
        return add(SupportTicket(organization_id=org[i], client_id=clients[i], title=name,
                                 priority=next(iter(TicketPriority)), kind="cambio", client_decision=state))
    pending = ticket("No aprobado", 0, None)
    approved = ticket("Con miembro existente", 0, "approved")
    fresh = ticket("Con miembro nuevo", 0, "approved")
    other = ticket("Cambio en otra organizacion", 1, "approved")
    db.commit()

API = "/api/v1"
def response(actual, expected, label):
    assert actual.status_code == expected, f"{label}: {actual.status_code}, esperado {expected}"
    print(f"HTTP {expected} | {label}", flush=True)
    return actual

with TestClient(app, raise_server_exceptions=False) as api:
    def auth(name):
        result = api.post(f"{API}/auth/login", json={"email":f"{name}@example.com", "password":password})
        assert result.status_code == 200, f"Sesion sintetica {name}: {result.status_code}"
        return {"Authorization": "Bearer " + result.json()["access_token"]}
    admin_a, admin_b, collab = auth("admin-a"), auth("admin-b"), auth("member-a")
    def add_member(actor, project, user, **kwargs):
        return api.post(f"{API}/project-members", headers=actor, json={"project_id":project,"user_id":user, **kwargs})
    def convert(actor, issue, project, user):
        return api.post(f"{API}/support-tickets/{issue}/convert", headers=actor, json={"project_id":project,"assigned_user_id":user})
    response(add_member(admin_a, projects[0], alice, role_in_project="Coordinacion",
                        can_publish_docs=True, is_required=True), 200, "Alta individual asigna miembro")
    repeated = response(add_member(admin_a, projects[0], alice, role_in_project="Otro"), 200, "Reintento de alta individual")
    assert repeated.json()["message"] == "Member already assigned"
    response(add_member(collab, projects[0], bob), 403, "Carnalito no puede agregar personas")
    response(add_member(admin_b, projects[0], foreign), 404, "Proyecto de otra organizacion")
    response(add_member(admin_a, projects[0], foreign), 404, "Persona de otra organizacion")
    response(add_member(admin_b, projects[1], foreign), 200, "Admin B puede operar en su propio proyecto")
    response(convert(admin_b, approved, projects[1], foreign), 404, "Ticket de otra organizacion")
    response(convert(admin_a, approved, projects[1], alice), 404, "Conversion a proyecto de otra organizacion")
    response(convert(admin_a, approved, projects[0], foreign), 404, "Conversion con responsable de otra organizacion")
    response(convert(collab, approved, projects[0], bob), 403, "Carnalito no puede convertir cambios")
    response(convert(admin_a, pending, projects[0], bob), 409, "Conversion exige aprobacion previa")
    response(convert(admin_a, approved, projects[0], alice), 200, "Conversion con miembro existente")
    response(convert(admin_a, approved, projects[0], alice), 409, "Repetir conversion no la vuelve a ejecutar")
    response(convert(admin_a, fresh, projects[0], bob), 200, "Conversion agrega al responsable nuevo")
    schema = response(api.get("/openapi.json"), 200, "Esquema de rutas del backend probado").json()["paths"]
    for route, ops in schema.items():
        if "project" in route and any(part in route for part in ("member", "team")):
            print(f"RUTA {','.join(sorted(ops))} {route}")


    def team_call(path, data, headers=admin_a):
        return api.post(f"{API}/{path}", headers=headers, json=data)

    def team_for(actor, users):
        return response(team_call("project-teams", {"name":"Equipo","user_ids":users}, actor), 200, "Crear equipo").json()["id"]

    def payload(project, team_id, users):
        preview = response(team_call(f"projects/{project}/team-preview", {"team_id":team_id}), 200, "Vista previa").json()
        return {"team_id":team_id,"user_ids":users,"preview_token":preview["preview_token"],"request_id":str(uuid4())}

    def confirm(project, data, actor=admin_a):
        return team_call(f"projects/{project}/team-confirmation", data, actor)

    def members(project):
        with SessionLocal() as db:
            return sorted(db.scalars(select(ProjectMember.user_id).where(ProjectMember.project_id==project)))

    team = team_for(admin_a, [alice,bob,alice])
    foreign_team = team_for(admin_b, [foreign])
    assert [x["id"] for x in api.get(f"{API}/project-teams", headers=admin_a).json()] == [team]
    response(team_call("project-teams", {"name":"Inválido","user_ids":[alice,foreign]}), 404, "Catálogo rechaza persona ajena")
    response(team_call(f"projects/{projects[0]}/team-preview", {"team_id":foreign_team}), 404, "Vista previa rechaza equipo ajeno")
    response(team_call(f"projects/{projects[1]}/team-preview", {"team_id":team}), 404, "Vista previa rechaza proyecto ajeno")

    def new_project(label):
        with SessionLocal.begin() as db:
            row = Project(organization_id=org[0],client_id=clients[0],name=label)
            db.add(row)
            db.flush()
            return row.id

    atom = new_project("Atomicidad")
    selection = payload(atom,team,[alice,bob])
    response(confirm(projects[1],selection),404,"Confirmación rechaza proyecto ajeno")
    response(confirm(atom,{**selection,"team_id":foreign_team}),404,"Confirmación rechaza equipo ajeno")
    response(confirm(atom,{**selection,"user_ids":[alice,foreign]}),404,"Confirmación rechaza persona ajena")
    response(confirm(atom,selection,collab),403,"Carnalito no confirma equipos")
    assert members(atom)==[]

    def fail_audit(_mapper,_connection,row):
        if row.action=="project.team_added":
            raise RuntimeError("Fallo de auditoría simulado en la prueba")

    event.listen(AuditLog,"before_insert",fail_audit)
    try:
        response(confirm(atom,selection),500,"Fallo controlado de auditoría")
    finally:
        event.remove(AuditLog,"before_insert",fail_audit)
    assert members(atom)==[]
    first = response(confirm(atom,selection),200,"Lote completo tras rollback").json()
    assert first["added_user_ids"]==[alice,bob]
    assert response(confirm(atom,selection),200,"Reintento idempotente").json()==first
    response(confirm(atom,{**selection,"user_ids":[alice]}),409,"Clave repetida con otros datos")
    assert members(atom)==[alice,bob]
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(AuditLog).where(
            AuditLog.action=="project.team_added", AuditLog.entity_id==str(atom)))==1

    history = new_project("Históricos")
    with SessionLocal.begin() as db:
        db.add_all(ProjectMember(project_id=history,user_id=alice,role_in_project=role)
                   for role in ("Coordinación","Soporte"))
    response(confirm(history,payload(history,team,[bob])),409,"Duplicados históricos impiden el lote")
    assert members(history)==[alice,alice]

    def wait_for_lock(minimum):
        deadline = time.monotonic()+6
        with engine.connect() as observer:
            while time.monotonic()<deadline:
                observer.exec_driver_sql("select pg_stat_clear_snapshot()")
                pids = set(observer.exec_driver_sql(
                    "select pid from pg_stat_activity where datname=current_database() "
                    "and position('FOR UPDATE' in query)>0 and cardinality(pg_blocking_pids(pid))>0"
                ).scalars())
                if len(pids)>=minimum:
                    return pids
                time.sleep(0.02)
        raise AssertionError(f"No se observaron {minimum} conexiones bloqueadas")

    for writer in ("equipo","individual","ticket"):
        project = new_project(f"Carrera {writer}")
        a = payload(project,team,[alice])
        b = payload(project,team,[alice])
        if writer=="ticket":
            with SessionLocal.begin() as db:
                issue = SupportTicket(organization_id=org[0],client_id=clients[0],title="Carrera ticket",
                                      priority=next(iter(TicketPriority)),kind="cambio",client_decision="approved")
                db.add(issue)
                db.flush()
                issue_id=issue.id
        def first_writer():
            if writer=="individual":
                return add_member(admin_a,project,alice)
            if writer=="ticket":
                return convert(admin_a,issue_id,project,alice)
            return confirm(project,a)
        with ThreadPoolExecutor(max_workers=2) as executor:
            with engine.begin() as holder:
                holder.exec_driver_sql("select id from projects where id=%s for update",(project,))
                first = executor.submit(first_writer)
                one = wait_for_lock(1)
                second = executor.submit(confirm,project,b)
                both = wait_for_lock(2)
                assert one < both
            response(first.result(timeout=10),200,f"Carrera {writer}: primer escritor")
            response(second.result(timeout=10),409,f"Carrera {writer}: vista previa obsoleta")
        assert members(project)==[alice]
    print("EQUIPOS_POSTGRES_OK | 3 carreras comprobadas con pg_blocking_pids")


    with SessionLocal.begin() as db:
        line_a = BusinessLine(organization_id=org[0],name="Dev",code="dev",family="dev")
        line_b = BusinessLine(organization_id=org[0],name="Sec",code="sec",family="sec")
        limited = User(organization_id=org[0],role_id=roles[RoleCode.ADMIN],role_code=RoleCode.ADMIN,
                       full_name="admin-limited",email="admin-limited@example.com",
                       password_hash=hash_password(password),status=UserStatus.ACTIVE,is_active=True)
        db.add_all([line_a,line_b,limited])
        db.flush()
        db.add_all([UserLine(user_id=limited.id,line_id=line_a.id),UserLine(user_id=alice,line_id=line_a.id),
                    UserLine(user_id=bob,line_id=line_b.id)])
        line_project = Project(organization_id=org[0],client_id=clients[0],name="Proyecto por línea",line_id=line_a.id)
        db.add(line_project)
        db.flush()
        scoped = line_project.id

    limited_admin = auth("admin-limited")
    detail = response(api.get(f"{API}/projects/{scoped}", headers=limited_admin), 200, "Detalle declara gestión del equipo")
    assert detail.json()["can_manage_team"] is True
    detail = response(api.get(f"{API}/projects/{projects[0]}", headers=collab), 200, "Detalle de carnalito asignado")
    assert detail.json()["can_manage_team"] is False
    result = response(team_call(f"projects/{scoped}/team-preview",{"team_id":team},limited_admin),200,"Admin limitado ve equipo compartido")
    assert [row["user_id"] for row in result.json()["members"]]==[alice]
    limited_payload={"team_id":team,"user_ids":[alice,bob],"preview_token":result.json()["preview_token"],"request_id":str(uuid4())}
    response(confirm(scoped,limited_payload,limited_admin),404,"Admin limitado no asigna persona de otra línea")
    assert members(scoped)==[]
    response(confirm(scoped,{**limited_payload,"user_ids":[alice]},limited_admin),200,"Admin limitado asigna persona visible")
    assert members(scoped)==[alice]

with SessionLocal() as db:
    members = db.scalars(select(ProjectMember).where(ProjectMember.project_id==projects[0])).all()
    assert sorted(x.user_id for x in members) == sorted((alice, bob))
    kept = next(x for x in members if x.user_id == alice)
    assert (kept.role_in_project, kept.can_publish_docs, kept.is_required) == ("Coordinacion", True, True)
    tasks = db.scalars(select(ProjectTask).where(ProjectTask.project_id==projects[0])).all()
    assert sorted(x.assigned_user_id for x in tasks)==sorted((alice,bob))
    assert all(x.organization_id==org[0] for x in tasks)
    assert db.scalar(select(func.count()).select_from(SupportTicketEvent).where(SupportTicketEvent.event_type=="change_converted", SupportTicketEvent.ticket_id.in_([approved,fresh])))==2
    for action, expected in (("project.member_added",1), ("support_ticket.change_converted",2)):
        assert db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action==action,AuditLog.organization_id==org[0],AuditLog.entity_id.in_([str(projects[0])] if action=="project.member_added" else [str(approved),str(fresh)])))==expected
    for ticket_id in (pending, other):
        assert db.get(SupportTicket,ticket_id).converted_project_id is None
    print("PERSISTENCIA_OK | membresias, atributos, tareas, eventos y auditoria")
print("VALIDACION_BACKEND_OK")

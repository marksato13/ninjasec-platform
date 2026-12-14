from app.db.models.enums import TicketPriority, FindingSeverity
from app.db.models.integration import Integration
from app.db.models.security_review import SecurityReview, ReviewFinding
from app.db.models.support_ticket import SupportTicket
from tests.test_seguimiento import API, _auth, mundo, org  # noqa: F401


def test_ticket_finding_task_navigation_and_isolation(db, http_client, mundo, org, seed_data):
    api = f"{API}/project-tasks"
    h, c = mundo["h"], http_client
    pid, other = mundo["p_infra"], mundo["p_b"]
    cid = mundo["a"].id
    connector = Integration(organization_id=org.id, client_id=cid, connector_type="manual",
                            name="Prueba interna", base_url="https://example.invalid")
    db.add(connector)
    db.flush()
    review = SecurityReview(organization_id=org.id, client_id=cid, integration_id=connector.id)
    db.add(review)
    db.flush()
    finding = ReviewFinding(review_id=review.id, severity=FindingSeverity.LOW, title="Actualizar informe")
    db.add(finding)
    db.flush()
    ticket = SupportTicket(organization_id=org.id, client_id=cid, finding_id=finding.id,
                           review_id=review.id, title="Entrega", priority=TicketPriority.LOW)
    db.add(ticket)
    db.commit()
    tid, fid = ticket.id, finding.id
    member, customer = _auth(mundo["t_miembro"]), _auth(mundo["t_a"])
    link = f"{api}/evidence/tickets/{tid}"
    tasks = f"{api}/"
    create = dict(project_id=pid, assigned_user_id=mundo["miembro"].id, title="Revisar entrega")
    assert c.post(tasks, headers=h, json={**create, "ticket_id":tid}).status_code == 404
    assert c.put(link, headers=h, json={"project_id":other}).status_code == 404
    assert c.put(link, headers=member, json={"project_id":pid}).status_code == 403
    assert c.put(link, headers=h, json={"project_id":pid}).status_code == 200
    assert c.put(link, headers=h, json={"project_id":pid}).status_code == 409
    assert c.get(link, headers=h).json()["project_id"] == pid
    result = c.get(f"{api}/evidence?project_id={pid}",headers=h)
    assert {(r["kind"], r["id"]) for r in result.json()} == {("ticket",tid), ("finding",fid)}, result.text
    assert c.get(f"{api}/evidence?project_id={mundo['p_dev']}",headers=h).json() == []
    for key, value in [("ticket_id",tid), ("finding_id",fid)]:
        assert c.post(tasks, headers=h, json={**create, "project_id":mundo["p_dev"],key:value}).status_code == 404
        assert c.post(tasks, headers=h, json={**create, "project_id":other,key:value}).status_code == 404
    both = {**create, "ticket_id":tid, "finding_id":fid}
    assert c.post(tasks,headers=h,json=both).status_code == 422
    res = c.post(tasks,headers=h,json={**create,"ticket_id":tid})
    assert res.status_code == 201, res.text
    task_id = res.json()["id"]
    url = tasks+str(task_id)
    assert [x["id"] for x in c.get(tasks, headers=h, params={"ticket_id":tid}).json()] == [task_id]
    assert c.put(url, headers=h, json={"ticket_id":None, "finding_id":fid}).json()["evidence"]["review_id"] == review.id
    assert not c.get(tasks,headers=h,params={"ticket_id":tid}).json()
    assert len(c.get(tasks,headers=h,params={"finding_id":fid}).json()) == 1
    assert c.get(tasks,headers=member,params={"finding_id":fid}).json() == []
    assert c.get(tasks,headers=customer,params={"finding_id":fid}).status_code == 404
    assert all(row["evidence"] is None for row in c.get(tasks,headers=customer).json())
    assert c.put(url,headers=h,json={"assigned_user_id":mundo["miembro"].id,"expected_member_id":999999}).status_code == 404
    assert c.put(url,headers=h,json={"finding_id":None,"ticket_id":None}).json()["evidence"] is None
    assert c.get(tasks,headers=h,params={"finding_id":fid}).json() == []


def test_reassign_and_complete_uses_final_owner_in_project_log(db, http_client, mundo, org, seed_data):
    from sqlalchemy import select
    from app.db.models.project_tracking import ProjectUpdate

    tasks = f"{API}/project-tasks/"
    pid, h = mundo["p_infra"], mundo["h"]
    create = dict(project_id=pid, assigned_user_id=mundo["miembro"].id, title="Revisar entrega final")
    created = http_client.post(tasks, headers=h, json=create)
    assert created.status_code == 201
    owner = mundo["admin"]
    url = f"{tasks}{created.json()['id']}"
    result = http_client.put(url, headers=h, json={"assigned_user_id": owner.id, "status": "done"})
    assert result.status_code == 200
    assert result.json()["assigned_user_id"] == owner.id
    entry = db.scalars(select(ProjectUpdate).where(
        ProjectUpdate.project_id == pid, ProjectUpdate.kind == "task_done",
    )).one()
    assert entry.title == f"{owner.full_name} completó: Revisar entrega final"

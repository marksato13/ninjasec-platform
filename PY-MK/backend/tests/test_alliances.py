"""Contrato HTTP de Alianzas sobre proyectos y organizaciones sintéticos."""

from sqlalchemy import select

from app.core.security import create_access_token
from app.db.models.enums import RoleCode
from app.db.models.organization import Organization
from app.db.models.user import User
from tests.test_seguimiento import API, _auth, _usuario, mundo, org  # noqa: F401

BASE = f"{API}/alliances"


def test_alianzas_visibilidad_reintentos_y_aislamiento(db, http_client, mundo, org):
    admin = mundo["h"]
    member = _auth(mundo["t_miembro"])
    qa = db.scalar(select(User).where(User.email == "seg-ajeno@ninjasec.local"))
    qa_auth = _auth(mundo["t_ajeno"])
    client = _auth(mundo["t_a"])
    project_a, project_b = mundo["p_infra"], mundo["p_b"]
    url_a, url_b = (f"{BASE}/projects/{pid}" for pid in (project_a, project_b))

    foreign_org = Organization(name="Organización externa QA", slug="alianzas-http-externa")
    db.add(foreign_org)
    db.commit()
    foreign = _usuario(db, foreign_org, RoleCode.ADMIN, "alianzas-externo@example.test")
    foreign_auth = _auth(create_access_token(foreign.email))

    def post(url, data, headers=admin, codes=(200, 201)):
        response = http_client.post(url, headers=headers, json=data)
        assert response.status_code in codes, response.text
        return response.json()

    def get(url, headers, status=200):
        response = http_client.get(url, headers=headers)
        assert response.status_code == status, response.text
        return response.json()

    for project, user_id in ((project_a, qa.id), (project_b, mundo["miembro"].id)):
        post(f"{API}/project-members", {"project_id": project, "user_id": user_id})

    wimiline = post(f"{BASE}/partners", {"name": "WIMILINE"})["id"]
    qa_partner = post(f"{BASE}/partners", {"name": "Aliada QA"})["id"]
    foreign_partner = post(f"{BASE}/partners", {"name": "Aliado ajeno"}, foreign_auth)["id"]

    assignment = {"partner_id": wimiline, "user_id": mundo["miembro"].id}
    wa = post(f"{url_a}/assignments", assignment)["id"]
    assert post(f"{url_a}/assignments", assignment)["id"] == wa
    wb = post(f"{url_b}/assignments", assignment)["id"]
    qa_a = post(f"{url_a}/assignments", {"partner_id": qa_partner, "user_id": qa.id})["id"]
    assert len({wa, wb, qa_a}) == 3
    post(f"{url_a}/assignments", {**assignment, "partner_id": foreign_partner}, codes=(404,))
    post(f"{url_b}/assignments", {"partner_id": qa_partner, "user_id": qa.id}, codes=(404,))

    post(f"{url_a}/deliveries", {"assignment_id": wa, "title": "Entrega compartida A", "shared": True})
    post(f"{url_a}/deliveries", {"assignment_id": wa, "title": "Anexo privado A", "shared": False})
    post(f"{url_b}/deliveries", {"assignment_id": wb, "title": "Entrega B", "shared": False})
    post(f"{url_b}/deliveries", {"assignment_id": wa, "title": "Intento cruzado", "shared": False}, codes=(404,))

    payment = {"assignment_id": wa, "concept": "Construcción A", "amount_minor": 90_000, "currency": "PEN"}
    first = post(f"{url_a}/settlements", payment)
    assert post(f"{url_a}/settlements", payment)["id"] == first["id"]
    post(f"{url_a}/settlements", {**payment, "assignment_id": qa_a}, codes=(409,))
    post(f"{url_a}/settlements", {
        **payment, "assignment_id": qa_a, "concept": "Dictamen A", "amount_minor": 25_000,
    })
    post(f"{url_b}/settlements", {
        **payment, "assignment_id": wb, "concept": "Entrega B", "amount_minor": 48_000,
    })

    def titles(data):
        return {row["title"] for row in data["deliveries"]}

    def amounts(data):
        return sorted(row["amount_minor"] for row in data["settlements"])

    finance = get(url_a, admin)
    assert finance["can_manage"] is True
    assert len(finance["assignments"]) == 2
    assert amounts(finance) == [25_000, 90_000]
    assert len(get(url_b, admin)["assignments"]) == 1
    assert amounts(get(url_b, member)) == [48_000]

    view_member = get(url_a, member)
    assert view_member["can_manage"] is False
    assert titles(view_member) == {"Entrega compartida A", "Anexo privado A"}
    assert amounts(view_member) == [90_000]
    view_qa = get(url_a, qa_auth)
    assert titles(view_qa) == {"Entrega compartida A"}
    assert amounts(view_qa) == [25_000]
    get(url_b, qa_auth, 404)

    view_client = get(url_a, client)
    assert view_client["can_manage"] is False
    assert titles(view_client) == {"Entrega compartida A"}
    assert view_client["settlements"] == []
    get(url_b, client, 404)
    get(url_a, foreign_auth, 404)
    post(f"{url_a}/settlements", payment, member, codes=(403,))



def test_aliado_externo_con_login_y_contratos_sin_equipo(db, http_client, mundo, org):
    from app.db.models.alliance import AllianceAssignment
    from app.db.models.project_member import ProjectMember
    from tests.test_seguimiento import CLAVE

    partner = _usuario(db, org, RoleCode.PARTNER, "externo-contrato@example.test")
    qa = _usuario(db, org, RoleCode.PARTNER, "qa-contrato@example.test")
    projects = [mundo["p_infra"], mundo["p_b"]]

    def login(user):
        response = http_client.post(f"{API}/auth/login", json={"email": user.email, "password": CLAVE})
        assert response.status_code == 200, response.text
        assert response.json()["redirect_to"] == "/portal/projects"
        return _auth(response.json()["access_token"])

    def write(path, data):
        response = http_client.post(BASE + path, headers=mundo["h"], json=data)
        assert response.status_code == 200, response.text
        return response.json()["id"]

    companies = [write("/partners", {"name": name}) for name in ("WIMILINE", "Aliada QA")]
    for project, company, user, amount in (
        (projects[0], companies[0], partner, 90000),
        (projects[0], companies[1], qa, 25000),
        (projects[1], companies[1], partner, 48000),
    ):
        path = f"/projects/{project}"
        assignment = write(path + "/assignments", {"partner_id": company, "user_id": user.id})
        write(path + "/deliveries", {"assignment_id": assignment, "title": f"Privada {amount}", "shared": False})
        write(path + "/settlements", {"assignment_id": assignment, "concept": f"Concepto {amount}",
                                       "amount_minor": amount, "currency": "PEN"})
    assert db.scalar(select(ProjectMember.id).where(ProjectMember.user_id.in_([partner.id, qa.id]))) is None

    headers = login(partner)
    qa_headers = login(qa)
    for path in ("/users/", "/projects/", "/project-tasks/github", f"/tracking/projects/{projects[0]}"):
        assert http_client.get(API + path, headers=headers).status_code == 403
    for owner, access, expected in ((headers, projects, (90000, 48000)), (qa_headers, projects[:1], (25000,))):
        assigned = http_client.get(BASE + "/projects", headers=owner)
        assert assigned.status_code == 200
        assert [p["id"] for p in assigned.json()] == access
        for pid, amount in zip(access, expected):
            result = http_client.get(f"{BASE}/projects/{pid}", headers=owner)
            assert result.status_code == 200, result.text
            assert [s["amount_minor"] for s in result.json()["settlements"]] == [amount]
            assert [d["title"] for d in result.json()["deliveries"]] == [f"Privada {amount}"]
            assert result.json()["can_manage"] is False
    assert http_client.get(f"{BASE}/projects/{projects[1]}", headers=qa_headers).status_code == 404
    assert http_client.post(BASE + "/partners", headers=headers, json={"name": "No permitido"}).status_code == 403
    db.query(AllianceAssignment).filter_by(project_id=projects[0], user_id=partner.id).delete()
    db.commit()
    assert http_client.get(f"{BASE}/projects/{projects[0]}", headers=headers).status_code == 404
    assert http_client.get(f"{BASE}/projects/{projects[1]}", headers=headers).status_code == 200

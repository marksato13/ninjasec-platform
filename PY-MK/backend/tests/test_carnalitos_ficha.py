"""Contrato de creación automática y vinculación de Carnalitos."""
from sqlalchemy import select

from app.db.models.client import Client
from app.db.models.collaborator_profile import CollaboratorProfile
from app.db.models.enums import RoleCode
from app.db.models.organization import Organization
from app.db.models.project import Project
from app.db.models.project_member import ProjectMember
from tests.test_users_security_isolation import API, _auth, _user


def test_alta_de_usuario_collaborator_crea_ficha_minima(db, http_client, seed_data, admin_token):
    headers = _auth(admin_token)
    created = http_client.post(f"{API}/users/", headers=headers, json={
        "organization_id": seed_data["org"].id,
        "role_code": "collaborator",
        "full_name": "Carnalito sintético",
        "email": "carnalito-alta@example.test",
        "password": "SoloFixture-12345!",
    })
    assert created.status_code == 201, created.text
    user = created.json()
    profile = db.scalars(select(CollaboratorProfile).where(CollaboratorProfile.user_id == user["id"])).one()
    assert profile.area is None
    assert profile.bio is None
    directory = http_client.get(f"{API}/collaborators/", headers=headers)
    assert directory.status_code == 200, directory.text
    entries = [row for row in directory.json() if row["user_id"] == user["id"]]
    assert len(entries) == 1
    assert (entries[0]["id"], entries[0]["full_name"]) == (profile.id, "Carnalito sintético")


def test_vinculacion_legada_idempotente_conserva_membresia_y_aislamiento(db, http_client, seed_data, admin_token):
    org_a = seed_data["org"].id
    org_b = Organization(name="Organización B Carnalitos", slug="carnalitos-qa-b")
    db.add(org_b)
    db.commit()
    legacy, _ = _user(db, org_a, RoleCode.COLLABORATOR, "carnalitos-legado")
    _, admin_b_token = _user(db, org_b.id, RoleCode.ADMIN, "carnalitos-b")
    client = Client(organization_id=org_a, company_name="Cliente sintético de Carnalitos")
    db.add(client)
    db.flush()
    project = Project(organization_id=org_a, client_id=client.id, name="Proyecto sintético")
    db.add(project)
    db.flush()
    member = ProjectMember(project_id=project.id, user_id=legacy.id, role_in_project="Desarrollo")
    db.add(member)
    db.commit()
    member_id = member.id
    profiles = select(CollaboratorProfile).where(CollaboratorProfile.user_id == legacy.id)
    assert db.scalar(profiles) is None

    payload = {"user_id": legacy.id, "position_title": "Desarrollo", "area": "Ninja Dev"}
    url = f"{API}/collaborators/"
    denied = http_client.post(url, headers=_auth(admin_b_token), json=payload)
    assert denied.status_code == 404
    assert db.scalar(profiles) is None

    first = http_client.post(url, headers=_auth(admin_token), json=payload)
    assert first.status_code == 201, first.text
    repeat = http_client.post(url, headers=_auth(admin_token), json={
        **payload, "position_title": "Otra posición", "area": "Ninja Sec",
    })
    assert repeat.status_code == 200, repeat.text
    profile = db.scalars(profiles).one()
    assert first.json()["id"] == repeat.json()["id"] == profile.id
    assert (repeat.json()["area"], repeat.json()["position_title"]) == ("Ninja Dev", "Desarrollo")
    db.refresh(profile)
    assert (profile.area, profile.position_title) == ("Ninja Dev", "Desarrollo")

    foreign_directory = http_client.get(url, headers=_auth(admin_b_token))
    assert foreign_directory.status_code == 200, foreign_directory.text
    assert legacy.id not in {entry["user_id"] for entry in foreign_directory.json()}
    assignments = db.scalars(select(ProjectMember).where(
        ProjectMember.project_id == project.id, ProjectMember.user_id == legacy.id
    )).all()
    assert [(item.id, item.role_in_project) for item in assignments] == [(member_id, "Desarrollo")]

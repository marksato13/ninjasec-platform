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


def test_backfill_primera_apertura_en_dos_organizaciones(db, http_client, seed_data, admin_token):
    from importlib import import_module

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    migration = import_module("app.db.migrations.versions.20261221_06_fichas_carnalitos")
    org_a = seed_data["org"].id
    other = Organization(name="QA Backfill B", slug="qa-backfill-b")
    db.add(other)
    db.commit()
    _, token_b = _user(db, other.id, RoleCode.ADMIN, "backfill-admin-b")
    a, _ = _user(db, org_a, RoleCode.COLLABORATOR, "backfill-legado-a")
    b, _ = _user(db, other.id, RoleCode.COLLABORATOR, "backfill-legado-b")
    kept, _ = _user(db, org_a, RoleCode.COLLABORATOR, "backfill-existente")
    saved = CollaboratorProfile(user_id=kept.id, area="Ninja Sec", position_title="Ficha original")
    db.add(saved)
    db.commit()
    saved_id = saved.id

    def transform(operation):
        with Operations.context(MigrationContext.configure(db.connection())):
            operation()
        db.commit()

    def directory(token, visible, hidden):
        result = http_client.get(f"{API}/collaborators/", headers=_auth(token))
        assert result.status_code == 200, result.text
        rows = result.json()
        assert all(sum(row["user_id"] == uid for row in rows) == 1 for uid in visible)
        assert not {row["user_id"] for row in rows}.intersection(hidden)
        return {row["user_id"]: row for row in rows if row["user_id"] in visible}

    transform(migration.upgrade)
    first_a = directory(admin_token, {a.id, kept.id}, {b.id})
    first_b = directory(token_b, {b.id}, {a.id, kept.id})
    assert (first_a[kept.id]["id"], first_a[kept.id]["area"], first_a[kept.id]["position_title"]) == (
        saved_id, "Ninja Sec", "Ficha original"
    )
    assert first_a[a.id]["area"] is None and first_b[b.id]["area"] is None
    transform(migration.downgrade)
    transform(migration.upgrade)
    assert directory(admin_token, {a.id, kept.id}, {b.id}) == first_a
    assert directory(token_b, {b.id}, {a.id, kept.id}) == first_b


def test_cambio_de_rol_crea_ficha_sin_duplicarla(db, http_client, seed_data):
    org = seed_data["org"].id
    _, token = _user(db, org, RoleCode.SUPER_ADMIN, "qa-fichas-super")
    person, _ = _user(db, org, RoleCode.ADMIN, "qa-fichas-conversion")
    assert db.scalar(select(CollaboratorProfile.id).where(CollaboratorProfile.user_id == person.id)) is None
    for _ in range(2):
        changed = http_client.put(f"{API}/users/{person.id}", headers=_auth(token),
                                  json={"role_code": "collaborator", "job_title": "QA"})
        assert changed.status_code == 200, changed.text
        response = http_client.get(f"{API}/collaborators/", headers=_auth(token))
        assert response.status_code == 200, response.text
        rows = [row for row in response.json() if row["user_id"] == person.id]
        assert len(rows) == 1 and rows[0]["position_title"] == "QA"

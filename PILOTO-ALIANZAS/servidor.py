"""Servidor local de la demo. Arranca únicamente con una base SQLite temporal."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory


def run():
    with TemporaryDirectory(prefix="alianzas-db-") as directory:
        database = Path(directory) / "demo.sqlite"
        os.environ["DATABASE_URL"] = f"sqlite:///{database.as_posix()}"
        os.environ["APP_ENV"] = "testing"
        os.environ["IS_PRODUCTION"] = "false"
        os.environ["SEED_ON_STARTUP"] = "false"
        os.environ["REDIS_URL"] = ""
        from secrets import token_urlsafe

        os.environ["JWT_SECRET_KEY"] = token_urlsafe(48)
        serve()


def serve():
    import uvicorn
    from fastapi import Depends, HTTPException
    from fastapi.responses import FileResponse
    from sqlalchemy import select

    from app.common.deps.auth import CurrentUser, get_current_user
    from app.common.deps.database import get_db
    from app.core.security import hash_password
    from app.db.base import Base
    from app.db.models.client import Client
    from app.db.models.enums import RoleCode, UserStatus
    from app.db.models.organization import Organization
    from app.db.models.project import Project
    from app.db.models.project_member import ProjectMember
    from app.db.models.role import Role
    from app.db.models.user import User
    from app.db.session import SessionLocal, engine
    from app.main import app
    from piloto import view

    Base.metadata.create_all(engine)
    projects = {}
    with SessionLocal.begin() as db:
        org = Organization(name="Alianzas sintéticas", slug="alianzas-qa")
        role = Role(code=RoleCode.COLLABORATOR.value, name="Colaborador")
        db.add_all([org, role])
        db.flush()
        org_id = org.id
        client = Client(organization_id=org_id, company_name="Cliente sintético")
        db.add(client)
        db.flush()
        for key in ("A", "B"):
            project = Project(organization_id=org_id, client_id=client.id, name=f"Proyecto {key}")
            db.add(project)
            db.flush()
            projects[key] = project.id
        password = hash_password("Alianzas-Local-2026!")
        for profile, grants in (("wimiline", ("A", "B")), ("qa", ("A",)), ("finanzas", ("A", "B")),
                                ("externo", ())):
            user = User(organization_id=org_id, role_id=role.id, role_code=RoleCode.COLLABORATOR,
                        full_name=profile, email=f"{profile}@example.test", password_hash=password,
                        status=UserStatus.ACTIVE, is_active=True)
            db.add(user)
            db.flush()
            for key in grants:
                db.add(ProjectMember(project_id=projects[key], user_id=user.id, project_role=profile))

    @app.get("/alianzas", include_in_schema=False)
    def portal():
        return FileResponse(Path(__file__).with_name("portal.html"), headers={"Cache-Control": "no-store"})

    @app.get("/api/v1/alianzas/{project}", include_in_schema=False)
    def project_view(project: str, user: CurrentUser = Depends(get_current_user), db=Depends(get_db)):
        membership = db.scalar(
            select(ProjectMember.project_role).join(Project, Project.id == ProjectMember.project_id)
            .where(Project.id == projects.get(project), Project.organization_id == user.organization_id,
                   ProjectMember.user_id == user.id)
        )
        if membership is None:
            raise HTTPException(404, "Proyecto fuera de alcance")
        try:
            return view(membership, project)
        except PermissionError as error:
            raise HTTPException(404, "Proyecto fuera de alcance") from error

    try:
        uvicorn.run(app, host="127.0.0.1", port=8947)
    finally:
        engine.dispose()


if __name__ == "__main__":
    run()

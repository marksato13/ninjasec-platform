"""Integridad del catálogo de formación y de su siembra."""

import re
from collections import Counter

import pytest
from sqlalchemy import func, select

from app.db import seed_planes_estudio as catalog
from app.db.models.study_plan import StudyEnrollment, StudyModule, StudyPlan, StudyProgress


LINES = {"dev", "sec", "infra", "cloud", "automate", "auditoria"}


@pytest.mark.parametrize("route", catalog.RUTAS, ids=lambda route: route["slug"])
def test_route_metadata_and_modules(route):
    assert route["line"] in LINES
    assert route["provider"] in {"fabricante", "ninjatech"}
    assert route["audience"] in {"colaborador", "cliente", "ambos"}
    modules = route["modules"]
    assert len(modules) >= 3
    for module in modules:
        assert module["objective"].strip()
        assert module["lab"].strip()
        assert module["estimated_hours"] > 0
    assert route["estimated_hours"] == sum(module["estimated_hours"] for module in modules)

    for record in (route, *modules):
        for key, value in record.items():
            if key.endswith("_url") and value is not None:
                assert value.startswith("https://"), value
            if isinstance(value, str):
                assert not re.search(r"\bhttp://", value), value


def test_catalog_coverage_and_unique_slugs():
    slugs = [plan["slug"] for plan in catalog.PLANES + catalog.RUTAS]
    assert len(slugs) == len(set(slugs))
    counts = Counter(route["line"] for route in catalog.RUTAS)
    assert all(counts[line] >= 4 for line in LINES)
    assert sum(route["audience"] in {"cliente", "ambos"} for route in catalog.RUTAS) >= 3


def test_reseeding_catalog_is_idempotent(db, seed_data):
    org_id = seed_data["org"].id
    expected = {plan["slug"]: plan for plan in catalog.PLANES + catalog.RUTAS}
    expected_module_count = sum(len(plan["modules"]) for plan in expected.values())

    for _ in range(2):
        assert catalog.sembrar_planes_de_estudio(db, org_id) == len(expected)
        plans = db.scalars(select(StudyPlan).where(StudyPlan.organization_id == org_id)).all()
        assert {plan.slug for plan in plans} == set(expected)
        module_count = db.scalar(
            select(func.count()).select_from(StudyModule).join(StudyPlan)
            .where(StudyPlan.organization_id == org_id)
        )
        assert module_count == expected_module_count

    for plan in plans:
        data = expected[plan.slug]
        for field in ("line", "provider", "audience", "repository_url", "target_certification", "exam_code"):
            assert getattr(plan, field) == data.get(field)
        assert [module.resource_url for module in plan.modules] == [
            module.get("resource_url") for module in data["modules"]
        ]


def test_reseeding_keeps_progress_and_prefers_builtin_plan(db, seed_data, monkeypatch):
    org_id = seed_data["org"].id
    catalog.sembrar_planes_de_estudio(db, org_id)
    plan = db.scalar(select(StudyPlan).where(
        StudyPlan.organization_id == org_id, StudyPlan.slug == catalog.NSE4["slug"],
    ))
    current = plan.modules[0]
    retired = StudyModule(position=90, title="Módulo retirado con avance", plan=plan)
    unused = StudyModule(position=91, title="Módulo retirado sin avance", plan=plan)
    enrollment = StudyEnrollment(organization_id=org_id, user_id=seed_data["collab"].id, plan=plan)
    db.add_all([retired, unused, enrollment])
    db.add_all([
        StudyProgress(enrollment=enrollment, module=module, status="completed")
        for module in (current, retired)
    ])
    db.flush()
    current_id, retired_id, unused_id = current.id, retired.id, unused.id

    monkeypatch.setattr(catalog, "RUTAS", [*catalog.RUTAS, {
        **catalog.NSE4, "name": "Duplicado del catálogo", "modules": [],
    }])
    try:
        catalog.sembrar_planes_de_estudio(db, org_id)
        assert plan.name == catalog.NSE4["name"]
        assert plan.modules[0].id == current_id
        progress = db.scalars(select(StudyProgress).where(
            StudyProgress.enrollment_id == enrollment.id,
        )).all()
        assert {entry.module_id: entry.status for entry in progress} == {
            current_id: "completed", retired_id: "completed",
        }
        assert db.get(StudyModule, retired_id) is not None
        assert db.get(StudyModule, unused_id) is None
    finally:
        db.delete(enrollment)
        for module_id in (retired_id, unused_id):
            if (module := db.get(StudyModule, module_id)) is not None:
                db.delete(module)
        db.commit()


def test_resembrar_no_pisa_lo_que_cambio_un_admin(db, seed_data):
    from sqlalchemy import select

    from app.db import seed_planes_estudio as catalog
    from app.db.models.study_plan import StudyPlan

    org_id = seed_data["org"].id
    catalog.sembrar_planes_de_estudio(db, org_id)
    ruta = next(r for r in catalog.RUTAS if r.get("repository_url"))
    plan = db.scalar(select(StudyPlan).where(StudyPlan.organization_id == org_id, StudyPlan.slug == ruta["slug"]))
    plan.repository_url = "https://github.com/otra-org/otro-repo"
    plan.audience = "colaborador" if ruta["audience"] != "colaborador" else "ambos"
    elegido = plan.audience
    db.commit()

    catalog.sembrar_planes_de_estudio(db, org_id)
    db.refresh(plan)
    assert plan.repository_url == "https://github.com/otra-org/otro-repo"
    assert plan.audience == elegido

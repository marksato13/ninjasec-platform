"""Descargas terminadas. Los reportes automáticos son internos y no contienen el archivo."""

import json

from fastapi import HTTPException
from sqlalchemy import func, select

from app.common.accesos import de_persona
from app.common.alcance import ve_cliente
from app.common.filtro_lineas import familias_de
from app.core.time_utils import utcnow
from app.db.models.audit_log import AuditLog
from app.db.models.enums import RoleCode
from app.db.models.report import AUTO_TEMPLATE, Report
from app.db.models.report_run import ReportRun
from app.db.models.user import User
from app.modules.audit.services.audit_service import AuditService

# Clave estable para la interfaz, formato y entidad original de auditoría.
EXPORTS = {
    "report.consolidated_export": ("consolidated", "xlsx", "reports"),
    "report.consolidated_pdf_export": ("consolidated", "pdf", "reports"),
    "device.export": ("devices", "xlsx", "devices"),
    "support_ticket.export": ("tickets", "xlsx", "support_tickets"),
    "security_review.export": ("reviews", "xlsx", "security_reviews"),
    "security_review.exported_pdf": ("review-pdf", "pdf", "security_reviews"),
    "lead.export": ("pipeline", "xlsx", "leads"),
}


def record_export(db, user, action, client_id, entity_id):
    """Una definición por autor, organización, cliente y tipo. Auditoría confirma todo junto."""
    kind, fmt, entity = EXPORTS[action]
    if client_id is not None and not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente fuera del alcance")
    scope = select(Report.id).where(
        Report.organization_id == user.organization_id,
        Report.created_by == user.id,
        Report.client_id == client_id,
        Report.template_name == AUTO_TEMPLATE,
        Report.report_type == kind,
    ).order_by(Report.id).limit(1)
    report_id = db.scalar(scope)
    if report_id is None:
        # Solo se serializa la primera descarga simultánea del mismo autor.
        db.scalar(select(User.id).where(
            User.id == user.id, User.organization_id == user.organization_id,
        ).with_for_update())
        report_id = db.scalar(scope)
        if report_id is None:
            report = Report(
                organization_id=user.organization_id, created_by=user.id,
                client_id=client_id, report_type=kind,
                title=f"Exportación · {kind}", template_name=AUTO_TEMPLATE,
            )
            db.add(report)
            db.flush()
            report_id = report.id
    now = utcnow()
    run = ReportRun(
        report_id=report_id, status="completed", started_at=now, finished_at=now,
        summary_json=json.dumps({"format": fmt, "action": action}),
    )
    db.add(run)
    db.flush()
    AuditService(db).record(
        user.organization_id, action, entity, entity_id, user.id,
        metadata_json=json.dumps({"report_id": report_id, "run_id": run.id}),
    )


def last_exports(db, user, client_id):
    dates = {kind: None for kind, _, _ in EXPORTS.values()}
    if client_id is not None and not ve_cliente(db, user, client_id):
        raise HTTPException(404, "Cliente fuera del alcance")
    if user.role not in (RoleCode.SUPER_ADMIN, RoleCode.ADMIN):
        return dates

    modules = de_persona(db, user).modulos
    allowed = {code for code, grant in modules.items() if grant.level != "none"}
    if client_id is not None and "clients" not in allowed:
        raise HTTPException(404, "Cliente fuera del alcance")
    visible = {"tickets", "devices", "reviews"} & allowed
    if "sec" not in familias_de(db, user):
        visible -= {"devices", "reviews"}
    if "reviews" in visible:
        visible.add("review-pdf")
    if {"devices", "tickets", "reviews"} <= visible and {"clients", "integrations"} <= allowed:
        visible.add("consolidated")
    if "leads" in allowed:
        visible.add("pipeline")

    runs = select(Report.report_type, func.max(ReportRun.finished_at)).join(
        ReportRun, Report.id == ReportRun.report_id,
    ).where(
        Report.organization_id == user.organization_id,
        Report.template_name == AUTO_TEMPLATE,
        Report.report_type.in_(visible),
        ReportRun.status == "completed",
        ReportRun.finished_at.is_not(None),
    ).group_by(Report.report_type)
    if user.role != RoleCode.SUPER_ADMIN:
        runs = runs.where(Report.created_by == user.id)
    if client_id is not None:
        runs = runs.where((Report.client_id == client_id) | (Report.report_type == "pipeline"))
    dates.update(db.execute(runs).all())

    # Antes del registro por ejecución no todas las acciones identificaban al cliente.
    # Recuperar solo las series sin fecha y nunca inferir un cliente por el recuento.
    missing = [action for action, (kind, _, _) in EXPORTS.items()
               if kind in visible and not dates[kind] and (client_id is None or kind == "pipeline")]
    if missing:
        history = select(AuditLog.action, func.max(AuditLog.created_at)).where(
            AuditLog.organization_id == user.organization_id,
            AuditLog.action.in_(missing),
            AuditLog.metadata_json.is_(None),
        ).group_by(AuditLog.action)
        if user.role != RoleCode.SUPER_ADMIN:
            history = history.where(AuditLog.user_id == user.id)
        for action, stamp in db.execute(history):
            kind = EXPORTS[action][0]
            if dates[kind] is None or stamp > dates[kind]:
                dates[kind] = stamp
    return {kind: stamp.isoformat() + "Z" if stamp else None for kind, stamp in dates.items()}

"""18-P-07. Barrido manual y programado con empresas ficticias."""
from datetime import date, datetime, timedelta

import pytest

from app.db.models.audit_log import AuditLog
from app.db.models.device import Device
from app.db.models.enums import ReviewStatus
from app.db.models.organization import Organization
from app.db.models.organization_alert_threshold import OrganizationAlertThreshold
from app.db.models.security_review import SecurityReview
from app.modules.alerts import daily
from app.modules.alerts.services import refresh
from tests.conftest import API, TestingSession
from tests.test_critical_device_alerts import _integration
from tests.test_modulos_por_persona import AD, CO, SA, _escenario

pytestmark = pytest.mark.usefixtures("seed_data")
NOW = datetime(2026, 12, 15, 3)  # 14 de diciembre, 22:00 en Lima


def _sample(db, org, *, status="active", days=None, end=date(2026, 12, 13)):
    integration = _integration(db, org.org)
    integration.status = status
    integration.license_expires_at = end
    device = Device(organization_id=org.org, integration_id=integration.id, hostname="demo", status="online")
    db.add(device)
    if days is not None:
        db.add(SecurityReview(organization_id=org.org, client_id=org.c, integration_id=integration.id,
                              status=ReviewStatus.CLOSED, executed_at=NOW - timedelta(days=days)))
    db.flush()
    return integration, device


def _sweep(db):
    count = refresh.refresh_active_organizations(session_factory=TestingSession)
    db.expire_all()
    return count


def test_manual_requires_super_admin_and_is_scoped(http_client, db, monkeypatch):
    monkeypatch.setattr(refresh, "utcnow", lambda: NOW)
    one, two = _escenario(db), _escenario(db)
    own, device = _sample(db, one)
    other, outside = _sample(db, two)
    valid, current = _sample(db, one, days=1, end=date(2026, 12, 14))
    retired, excluded = _sample(db, one, status="retired")
    db.commit()
    url = f"{API}/alerts/refresh"
    for role in (AD, CO):
        assert http_client.post(url, headers=one.h[role]).status_code == 403
    response = http_client.post(url, headers=one.h[SA])
    assert response.status_code == 200
    assert response.json() == {"integrations_marked_risk": 1, "devices_marked_pending_review": 1}
    db.expire_all()
    assert (own.status, device.status) == ("risk", "pending_review")
    assert (other.status, outside.status) == (valid.status, current.status) == ("active", "online")
    assert (retired.status, excluded.status) == ("retired", "online")
    log = db.query(AuditLog).filter_by(organization_id=one.org, action="alerts.refresh").one()
    assert log.user_id == one.u[SA]


def test_daily_thresholds_and_idempotence_by_local_date(db, monkeypatch):
    monkeypatch.setattr(refresh, "utcnow", lambda: NOW)
    one, two, disabled = _escenario(db), _escenario(db), _escenario(db)
    db.get(Organization, disabled.org).status = "inactive"
    db.add(OrganizationAlertThreshold(organization_id=one.org, no_review_days=10))
    _, stale = _sample(db, one, days=11)
    _, boundary = _sample(db, one, days=10)
    valid, recent = _sample(db, two, days=11, end=date(2026, 12, 14))
    inactive, device = _sample(db, disabled)
    _, retired = _sample(db, one)
    retired.status = "retired"
    db.commit()
    assert _sweep(db) >= 2
    assert _sweep(db) == 0
    assert (stale.status, boundary.status, recent.status) == ("pending_review", "online", "online")
    assert (valid.status, retired.status) == ("active", "retired")
    assert (inactive.status, device.status) == ("active", "online")
    logs = db.query(AuditLog).filter_by(organization_id=two.org, action=refresh.SCHEDULED)
    assert logs.one().entity_id == "2026-12-14" and logs.one().user_id is None
    monkeypatch.setattr(refresh, "utcnow", lambda: NOW + timedelta(hours=4))
    assert _sweep(db) >= 2
    assert valid.status == "risk"
    assert logs.count() == 2


def test_error_rolls_back_only_failed_organization_and_allows_retry(db, monkeypatch):
    monkeypatch.setattr(refresh, "utcnow", lambda: NOW)
    one, two = _escenario(db), _escenario(db)
    failed, device = _sample(db, one)
    good, _ = _sample(db, two)
    db.commit()
    record = refresh.AuditService.record

    def with_failure(self, org_id, *args, **kwargs):
        if org_id == one.org:
            raise RuntimeError("Error de auditoría simulado")
        return record(self, org_id, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(refresh.AuditService, "record", with_failure)
        _sweep(db)
    assert (failed.status, device.status, good.status) == ("active", "online", "risk")
    assert _sweep(db) == 1
    assert (failed.status, device.status) == ("risk", "pending_review")


def test_cli_requires_explicit_enable():
    with pytest.raises(SystemExit) as exc:
        daily.main([])
    assert exc.value.code == 2

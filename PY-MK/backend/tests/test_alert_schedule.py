"""18-P-07. Calendario del barrido con reloj simulado y sin ejecutar cambios reales."""

import asyncio
from datetime import UTC, datetime, timedelta
from threading import get_ident

import pytest

from app.modules.alerts.services.schedule import next_run_utc, run_daily


@pytest.mark.parametrize(
    ("now", "hour", "expected"),
    [
        ("2026-12-14T06:59:59.999999Z", 2, "2026-12-14T07:00:00Z"),
        ("2026-12-14T07:00:00Z", 2, "2026-12-15T07:00:00Z"),
        ("2026-12-14T02:00:01-05:00", 2, "2026-12-15T07:00:00Z"),
        ("2026-01-01T03:59:00Z", 23, "2026-01-01T04:00:00Z"),
        ("2026-12-31T23:59:00-05:00", 0, "2027-01-01T05:00:00Z"),
        ("2028-02-28T20:00:00+01:00", 2, "2028-02-29T07:00:00Z"),
    ],
)
def test_next_run_uses_lima_calendar_and_returns_utc(now, hour, expected):
    instant = datetime.fromisoformat(now)
    result = next_run_utc(instant, hour)

    assert result.utcoffset() == timedelta(0)
    assert result == datetime.fromisoformat(expected)
    assert result > instant


def test_next_run_requires_timezone():
    with pytest.raises(ValueError):
        next_run_utc(datetime(2026, 12, 14, 2))


@pytest.mark.parametrize("hour", [-1, 24, 2.5, 2.0, True, False, "2", None])
def test_next_run_rejects_invalid_hours(hour):
    with pytest.raises(ValueError):
        next_run_utc(datetime(2026, 12, 14, tzinfo=UTC), hour)


def test_stop_interrupts_wait_without_refresh():
    stop = asyncio.Event()
    delays = []

    async def wait(event, seconds):
        assert event is stop
        delays.append(seconds)
        event.set()
        return True

    def refresh():
        pytest.fail("Barrido tras la parada")

    now = datetime(2026, 12, 14, 3, 55, tzinfo=UTC)
    asyncio.run(run_daily(refresh, stop, hour=23, clock=lambda: now, wait=wait))
    assert delays == [300]


def test_refresh_failure_waits_for_next_night_and_runs_off_event_loop():
    stop = asyncio.Event()
    now = datetime(2026, 12, 14, 6, 59, 45, tzinfo=UTC)
    loop_thread = get_ident()
    delays = []
    runs = []

    async def wait(event, seconds):
        nonlocal now
        delays.append(seconds)
        if len(delays) == 3:
            event.set()
            return True
        now += timedelta(seconds=seconds)
        return False

    def refresh():
        nonlocal now
        runs.append((now, get_ident()))
        if len(runs) == 1:
            # El fallo ocurre tres minutos después de iniciar el primer barrido.
            now += timedelta(minutes=3)
            raise RuntimeError("Fallo simulado")

    asyncio.run(run_daily(refresh, stop, clock=lambda: now, wait=wait))

    assert delays == [15, 86_220, 86_400]
    assert [instant for instant, _ in runs] == [
        datetime(2026, 12, 14, 7, tzinfo=UTC),
        datetime(2026, 12, 15, 7, tzinfo=UTC),
    ]
    assert all(thread != loop_thread for _, thread in runs)


def test_clock_adjustment_does_not_run_before_target():
    stop = asyncio.Event()
    now = datetime(2026, 12, 14, 6, 59, 45, tzinfo=UTC)
    delays = []
    runs = []

    async def wait(event, seconds):
        nonlocal now
        delays.append(seconds)
        now += timedelta(seconds=seconds - (45 if len(delays) == 1 else 0))
        return False

    def refresh():
        runs.append(now)
        stop.set()

    asyncio.run(run_daily(refresh, stop, clock=lambda: now, wait=wait))
    assert delays == [15, 45]
    assert runs == [datetime(2026, 12, 14, 7, tzinfo=UTC)]


def test_stop_signal_and_restore_handlers(monkeypatch):
    from app.modules.alerts import daily

    handlers = {daily.signal.SIGINT: object(), daily.signal.SIGTERM: object()}
    original = handlers.copy()

    def install(sig, fn):
        previous, handlers[sig] = handlers[sig], fn
        return previous

    async def run(refresh, stop, hour):
        assert hour == 4 and not stop.is_set()
        handlers[daily.signal.SIGTERM](daily.signal.SIGTERM, None)
        await asyncio.wait_for(stop.wait(), 1)

    from types import SimpleNamespace

    # No interceptar las señales internas que instala asyncio.run.
    monkeypatch.setattr(daily, "signal", SimpleNamespace(
        SIGINT=daily.signal.SIGINT, SIGTERM=daily.signal.SIGTERM, signal=install,
    ))
    monkeypatch.setattr(daily, "run_daily", run)
    daily.main(["--enable", "--hour", "4"])
    assert handlers == original

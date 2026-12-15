"""Reloj del barrido nocturno. Importarlo no arranca procesos ni consulta la BD."""
import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta, timezone

LIMA = timezone(timedelta(hours=-5), name="America/Lima")
logger = logging.getLogger(__name__)


def next_run_utc(now: datetime, hour: int = 2) -> datetime:
    if now.utcoffset() is None or type(hour) is not int or not 0 <= hour < 24:
        raise ValueError("Indica un instante con zona horaria y una hora entera entre 0 y 23.")
    local = now.astimezone(LIMA)
    target = local.replace(hour=hour, minute=0, second=0, microsecond=0)
    if target <= local:
        target += timedelta(days=1)
    return target.astimezone(UTC)


async def _wait(stop: asyncio.Event, seconds: float) -> bool:
    try:
        await asyncio.wait_for(stop.wait(), timeout=seconds)
        return True
    except TimeoutError:
        return False


async def run_daily(
    refresh: Callable[[], object], stop: asyncio.Event, hour: int = 2, *,
    clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    wait: Callable[[asyncio.Event, float], Awaitable[bool]] = _wait,
) -> None:
    """No ejecutar al iniciar ni recuperar varios días de golpe al reanudar."""
    while not stop.is_set():
        now = clock()
        target = next_run_utc(now, hour)
        while (remaining := (target - now.astimezone(UTC)).total_seconds()) > 0:
            if await wait(stop, remaining) or stop.is_set():
                return
            # La espera usa un reloj monótono. La hora local puede haberse corregido.
            now = clock()
        try:
            await asyncio.to_thread(refresh)
        except Exception:
            # Nunca volcar detalles de conexión, parámetros SQL o datos del cliente.
            logger.error("Falló el barrido diario. La siguiente ejecución conserva el horario de Lima.")

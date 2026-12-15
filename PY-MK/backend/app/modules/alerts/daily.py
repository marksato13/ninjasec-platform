"""Proceso opcional, separado de la API. Requiere activación explícita."""
import argparse
import asyncio
import logging
import signal

from app.modules.alerts.services.refresh import refresh_active_organizations
from app.modules.alerts.services.schedule import run_daily


async def _serve(hour: int) -> None:
    """Cerrar al recibir una señal y dejar terminar el lote en curso."""
    loop = asyncio.get_running_loop()
    stop = asyncio.Event()

    def request_stop(signum, frame):
        loop.call_soon_threadsafe(stop.set)

    previous = {}
    try:
        for sig in (signal.SIGTERM, signal.SIGINT):
            previous[sig] = signal.signal(sig, request_stop)
        await run_daily(refresh_active_organizations, stop, hour)
    finally:
        for sig, handler in previous.items():
            signal.signal(sig, handler)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Barrido diario de avisos en hora de Lima")
    parser.add_argument("--enable", action="store_true", required=True,
                        help="Autoriza el proceso diario para las empresas activas de esta base")
    parser.add_argument("--hour", type=int, choices=range(24), default=2)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_serve(args.hour))


if __name__ == "__main__":
    main()

"use client";

import { useEffect } from "react";

export function ErrorVista({ error, reset, inicio, titulo: Titulo = "h2" }: { error: Error & { digest?: string }; reset: () => void; inicio: string; titulo?: "h1" | "h2" }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="page-stack">
      <div className="panel" role="alert">
        <Titulo className="titulo-panel">Esta pantalla no se pudo mostrar</Titulo>
        <p>Vuelve a intentarlo. Si sigue igual, avisa al equipo de Ninja Tech.</p>
        {error.digest ? <p className="muted-small">Referencia: {error.digest}</p> : null}
        <div className="panel-actions">
          <button type="button" className="button button-primary" onClick={reset}>Reintentar</button>
          {/* Carga completa a propósito: descarta el estado que provocó el fallo. */}
          <a className="button button-ghost" href={inicio}>Ir al inicio</a>
        </div>
      </div>
    </section>
  );
}

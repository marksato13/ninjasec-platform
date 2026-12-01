"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { clasificarPorLinea, getClasificacion, type Clasificado, type LineaNegocio } from "@/lib/api";
import { notifyError } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";

const TIPO: Record<Clasificado["entity"], string> = {
  client: "Clientes", project: "Proyectos", service: "Servicios", lead: "Posibles clientes", request: "Solicitudes", ticket: "Tickets", application: "Postulaciones",
};
const mensaje = (e: unknown) => (e instanceof Error ? e.message : undefined);

function Fila({ dato, lineas }: { dato: Clasificado; lineas: LineaNegocio[] }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (ids: number[]) => clasificarPorLinea(dato.entity, dato.id, ids),
    onSuccess: (nuevo) =>
      qc.setQueryData<Clasificado[]>(QK.lineClassification(), (l) =>
        l?.map((x) => (x.entity === nuevo.entity && x.id === nuevo.id ? nuevo : x)),
      ),
    onError: (e) => notifyError("No se pudo guardar", mensaje(e)),
  });
  // Mientras se guarda se ve lo elegido; si falla, vuelve a lo que hay en el servidor.
  const puestas = m.isPending ? m.variables : dato.line_ids;
  // Una línea apagada sigue saliendo si el dato ya la tiene.
  const visibles = lineas.filter((l) => l.is_active || dato.line_ids.includes(l.id));
  if (dato.entity === "client") {
    return (
      <fieldset className="m-0 min-w-0 border-0 p-0" disabled={m.isPending}>
        <legend className="p-0 [overflow-wrap:anywhere]">{dato.name}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {visibles.map((l) => {
            const puesta = puestas.includes(l.id);
            return (
              <label key={l.id} className="flex min-h-[32px] items-center gap-2">
                <input
                  type="checkbox"
                  style={{ width: "auto" }}
                  checked={puesta}
                  aria-label={`${l.name} para ${dato.name}`}
                  onChange={() => m.mutate(puesta ? puestas.filter((x) => x !== l.id) : [...puestas, l.id])}
                />
                <span>{l.name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  }
  return (
    <label className="grid min-w-0 items-center gap-2 sm:grid-cols-[1fr_220px]">
      <span className="min-w-0 [overflow-wrap:anywhere]">{dato.name}</span>
      <select
        value={puestas[0] ?? ""}
        disabled={m.isPending}
        onChange={(e) => m.mutate(e.target.value ? [Number(e.target.value)] : [])}
      >
        <option value="">Sin línea</option>
        {visibles.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
    </label>
  );
}

/** A qué línea pertenece cada dato. Un cliente puede tener varias. */
export function ClasificarPorLinea({ lineas }: { lineas: LineaNegocio[] }) {
  const q = useQuery({ queryKey: QK.lineClassification(), queryFn: getClasificacion });
  const [tipo, setTipo] = useState<Clasificado["entity"]>("client");
  const datos = q.data ?? [];
  const sinLinea = (t: string) => datos.filter((d) => d.entity === t && d.line_ids.length === 0).length;
  const filas = datos.filter((d) => d.entity === tipo);
  return (
    <article className="panel">
      <div className="panel-head"><h3>Qué es de cada línea</h3></div>
      <p className="muted-small">Las cotizaciones y órdenes son de la línea de su solicitud. Cada admin ve solo lo de sus líneas; sin línea, solo quien las tiene todas.</p>
      {q.error ? <p className="form-error" role="alert">No se pudo cargar: {mensaje(q.error)}</p> : null}
      {q.isLoading ? <p className="muted-small" role="status">Cargando…</p> : null}
      {q.data ? (
        <>
          <label className="grid max-w-[320px] gap-1">
            <span className="muted-small">Tipo de dato</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value as Clasificado["entity"])}>
              {(Object.keys(TIPO) as Clasificado["entity"][]).map((t) => (
                <option key={t} value={t}>{TIPO[t]} (sin línea: {sinLinea(t)})</option>
              ))}
            </select>
          </label>
          <div className="mt-3 grid gap-3">
            {filas.length ? filas.map((d) => <Fila key={`${d.entity}:${d.id}`} dato={d} lineas={lineas} />)
              : <p className="muted-small">No hay ninguno.</p>}
          </div>
        </>
      ) : null}
    </article>
  );
}

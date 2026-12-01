"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Plus } from "lucide-react";

import { createQuote, getClients, getQuotes, getWorkRequests, moveWorkRequest } from "@/lib/api";
import { askReason, notifyError } from "@/lib/alerts";
import { AvisoModo } from "@/components/dashboard/chip-linea";
import { useLineas } from "@/lib/hooks/use-lineas";
import { QK } from "@/lib/query-keys";
import { COTIZACION, diaDeLima, dinero, PRIORIDAD, SOLICITUD } from "@/components/ordenes/etiquetas";
import { FormSolicitud } from "@/components/ordenes/form-solicitud";
import { Insignia } from "@/components/ordenes/piezas";
import { fechaCorta, mensajeError } from "@/components/ninja-dev/etiquetas";
import s from "@/components/ordenes/ordenes.module.css";

export default function SolicitudesPage() {
  const qc = useQueryClient();
  const router = useRouter();
  const [filtro, setFiltro] = useState("");
  const [nueva, setNueva] = useState(false);

  const { data: todas = [], isLoading, error } = useQuery({ queryKey: QK.workRequests(), queryFn: getWorkRequests });
  const { modo, nombre: nombreLinea, enModo } = useLineas();
  const solicitudes = todas.filter((x) => enModo(x.line_id));
  const { data: cotizaciones = [], error: errorCot } = useQuery({ queryKey: QK.quotes(), queryFn: getQuotes });
  const { data: clientes = [] } = useQuery({ queryKey: QK.clients(), queryFn: getClients });
  const empresa = new Map(clientes.map((c) => [c.id, c.company_name]));

  const mover = useMutation({
    mutationFn: (v: { id: number; status: "reviewing" | "discarded"; note?: string }) => moveWorkRequest(v.id, v.status, v.note),
    onSettled: () => qc.invalidateQueries({ queryKey: QK.workRequests() }),
    onError: (e: unknown) => notifyError("No se pudo cambiar la solicitud", mensajeError(e)),
  });
  const cotizar = useMutation({
    mutationFn: (id: number) => createQuote(id, { items: [], valid_until: diaDeLima(15), currency: "PEN", with_igv: true }),
    onSuccess: (q) => {
      qc.setQueryData(QK.quote(q.id), q);
      void qc.invalidateQueries({ queryKey: QK.quotes() });
      router.push(`/dashboard/quotes/${q.id}`);
    },
    onError: (e: unknown) => notifyError("No se pudo crear la cotización", mensajeError(e)),
  });

  async function descartar(id: number) {
    const note = await askReason({ title: "¿Por qué se descarta?", text: "El cliente verá este motivo.", confirmText: "Descartar solicitud" });
    if (note !== null) mover.mutate({ id, status: "discarded", note });
  }

  const visibles = solicitudes.filter((x) => !filtro || x.status === filtro);
  const ocupado = mover.isPending || cotizar.isPending;

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div><h2>Solicitudes y cotizaciones</h2><AvisoModo modo={modo} visibles={solicitudes.length} total={todas.length} /></div>
        <button className="button button-primary" type="button" onClick={() => setNueva(true)}>
          <Plus size={14} aria-hidden="true" /> Nueva solicitud
        </button>
      </div>
      <div className="panel-actions">
        <select aria-label="Filtrar por estado" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(SOLICITUD).map(([k, v]) => <option key={k} value={k}>{v.texto}</option>)}
        </select>
      </div>
      <article className="panel">
        {errorCot ? <p className="form-error" role="alert">No se pudieron cargar las cotizaciones.</p> : null}
        {isLoading ? <div className="empty-state">Cargando solicitudes…</div>
          : error ? <p className="form-error" role="alert">No se pudieron cargar las solicitudes: {mensajeError(error)}</p>
          : visibles.length === 0 ? (
            <div className="empty-state"><Inbox size={24} aria-hidden="true" /> {todas.length ? "Ninguna solicitud con estos filtros." : "Todavía no hay solicitudes."}</div>
          ) : (
            <div className={s.tarjetas}>
              {visibles.map((r) => {
                const suyas = cotizaciones.filter((q) => q.request_id === r.id);
                const abierta = suyas.some((q) => q.status === "draft" || q.status === "sent");
                return (
                  <div className={s.tarjeta} key={r.id}>
                    <div className={s.cabeza}>
                      <span className={s.titulo}>{r.title}</span>
                      <Insignia estado={r.status} de={SOLICITUD} />
                    </div>
                    <span className="muted-small">
                      {empresa.get(r.client_id) ?? `Cliente #${r.client_id}`}, prioridad {PRIORIDAD[r.priority].toLowerCase()}, {fechaCorta(r.created_at)}
                    </span>
                    {nombreLinea(r.line_id) ? <span className="tag">{nombreLinea(r.line_id)}</span> : null}
                    {r.description ? <p className={`doc-summary ${s.texto}`}>{r.description}</p> : null}
                    {suyas.map((q) => (
                      <div className={s.fila} key={q.id}>
                        <Link className="link-inline" href={`/dashboard/quotes/${q.id}`}>{q.number}</Link>
                        <Insignia estado={q.status} de={COTIZACION} />
                        <span className={s.numero}>{dinero(q.total, q.currency)}</span>
                        {q.work_order_id ? <Link className="link-inline" href={`/dashboard/work-orders/${q.work_order_id}`}>Ver orden</Link> : null}
                      </div>
                    ))}
                    <div className={s.fila}>
                      {r.status === "new" ? (
                        <button className="button button-secondary button-sm" type="button" disabled={ocupado} onClick={() => mover.mutate({ id: r.id, status: "reviewing" })}>Pasar a revisión</button>
                      ) : null}
                      {r.status === "reviewing" && !abierta && !errorCot ? (
                        <>
                          <button className="button button-primary button-sm" type="button" disabled={ocupado} onClick={() => cotizar.mutate(r.id)}>Crear cotización</button>
                          <button className="button button-ghost button-sm" type="button" disabled={ocupado} onClick={() => descartar(r.id)}>Descartar</button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </article>
      {nueva ? <FormSolicitud comoCliente={false} onClose={() => setNueva(false)} /> : null}
    </section>
  );
}

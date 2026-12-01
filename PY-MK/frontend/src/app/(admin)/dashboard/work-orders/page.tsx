"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";

import { getWorkOrders } from "@/lib/api";
import { AvisoModo } from "@/components/dashboard/chip-linea";
import { useLineas } from "@/lib/hooks/use-lineas";
import { QK } from "@/lib/query-keys";
import { ORDEN } from "@/components/ordenes/etiquetas";
import { Insignia } from "@/components/ordenes/piezas";
import { fechaCorta, mensajeError } from "@/components/ninja-dev/etiquetas";
import s from "@/components/ordenes/ordenes.module.css";

export default function OrdenesPage() {
  const [estado, setEstado] = useState("");
  const [tecnico, setTecnico] = useState("");
  const { data: todas = [], isLoading, error } = useQuery({ queryKey: QK.workOrders(), queryFn: getWorkOrders });
  const { modo, nombre: nombreLinea, enModo } = useLineas();
  const ordenes = todas.filter((o) => enModo(o.line_id));

  const tecnicos = [...new Map(ordenes.filter((o) => o.assigned_to).map((o) => [o.assigned_to, o.assignee_name ?? ""]))];
  const visibles = ordenes.filter((o) => (!estado || o.status === estado) && (!tecnico || String(o.assigned_to) === tecnico));
  const porCerrar = ordenes.filter((o) => o.status === "accepted").length;

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div><h2>Órdenes de trabajo</h2><AvisoModo modo={modo} visibles={ordenes.length} total={todas.length} /></div>
        {porCerrar ? (
          <button className="button button-secondary button-sm" type="button" onClick={() => { setEstado("accepted"); setTecnico(""); }}>
            {porCerrar === 1 ? "1 aceptada sin cerrar" : `${porCerrar} aceptadas sin cerrar`}
          </button>
        ) : null}
      </div>
      <div className="panel-actions">
        <select aria-label="Filtrar por estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(ORDEN).map(([k, v]) => <option key={k} value={k}>{v.texto}</option>)}
        </select>
        <select aria-label="Filtrar por responsable" value={tecnico} onChange={(e) => setTecnico(e.target.value)}>
          <option value="">Todos los responsables</option>
          {tecnicos.map(([id, nombre]) => <option key={id} value={String(id)}>{nombre}</option>)}
        </select>
      </div>
      <article className="panel">
        {isLoading ? <div className="empty-state">Cargando órdenes…</div>
          : error ? <p className="form-error" role="alert">No se pudieron cargar las órdenes: {mensajeError(error)}</p>
          : visibles.length === 0 ? (
            <div className="empty-state">
              <ClipboardList size={24} aria-hidden="true" />
              {todas.length ? "Ninguna orden con estos filtros." : "Todavía no hay órdenes. Se crean al aprobar una cotización."}
            </div>
          ) : (
            <div className={s.tarjetas}>
              {visibles.map((o) => (
                <div className={`${s.tarjeta} ${o.status === "accepted" ? s.alto : ""}`} key={o.id}>
                  <div className={s.cabeza}>
                    <span className={s.titulo}><Link href={`/dashboard/work-orders/${o.id}`}>{o.number}: {o.title}</Link></span>
                    <Insignia estado={o.status} de={ORDEN} />
                  </div>
                  <span className="muted-small">
                    {[o.client_name, o.site_name, o.assignee_name ?? "Sin responsable", o.scheduled_for ? fechaCorta(o.scheduled_for) : "Sin fecha"].filter(Boolean).join(", ")}
                  </span>
                  {nombreLinea(o.line_id) ? <span className="tag">{nombreLinea(o.line_id)}</span> : null}
                </div>
              ))}
            </div>
          )}
      </article>
    </section>
  );
}

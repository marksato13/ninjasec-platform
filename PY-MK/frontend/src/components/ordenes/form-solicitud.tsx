"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { createWorkRequest, getAllClientSites, getClients, type Prioridad } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";
import { Modal } from "@/components/ui/modal";
import { PRIORIDAD } from "./etiquetas";
import s from "./ordenes.module.css";

/** Pedir un trabajo. Si lo pide el cliente, su empresa la pone el servidor. */
export function FormSolicitud({ comoCliente, onClose }: { comoCliente: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [cliente, setCliente] = useState("");
  const [sede, setSede] = useState("");
  const [titulo, setTitulo] = useState("");
  const [detalle, setDetalle] = useState("");
  const [prioridad, setPrioridad] = useState<Prioridad>("medium");

  const clientes = useQuery({ queryKey: QK.clients(), queryFn: getClients, enabled: !comoCliente });
  const sedes = useQuery({ queryKey: QK.allClientSites(), queryFn: getAllClientSites });
  const opciones = (sedes.data ?? []).filter((x) => comoCliente || String(x.client_id) === cliente);

  const crear = useMutation({
    mutationFn: () => createWorkRequest({
      ...(comoCliente ? {} : { client_id: Number(cliente) }),
      site_id: sede ? Number(sede) : null, title: titulo.trim(), description: detalle.trim() || null, priority: prioridad,
    }),
    onSuccess: () => {
      notifySuccess("Solicitud registrada");
      void qc.invalidateQueries({ queryKey: QK.workRequests() });
      onClose();
    },
    onError: (e: unknown) => notifyError("No se pudo registrar la solicitud", e instanceof Error ? e.message : undefined),
  });

  return (
    <Modal isOpen title="Nueva solicitud" onClose={onClose}>
      <form className="entity-form" onSubmit={(e) => { e.preventDefault(); if (!crear.isPending) crear.mutate(); }}>
        {comoCliente ? null : (
          <label className={s.campo}>
            <span className="muted-small">Cliente</span>
            <select value={cliente} onChange={(e) => { setCliente(e.target.value); setSede(""); }} required>
              <option value="">{clientes.error ? "No se pudieron cargar los clientes" : "Elige un cliente"}</option>
              {(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
            </select>
          </label>
        )}
        <label className={s.campo}>
          <span className="muted-small">Sede (opcional)</span>
          <select value={sede} onChange={(e) => setSede(e.target.value)}>
            <option value="">{sedes.error ? "No se pudieron cargar las sedes" : "Sin sede"}</option>
            {opciones.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className={s.campo}>
          <span className="muted-small">Qué se necesita</span>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} minLength={3} maxLength={200} required />
        </label>
        <label className={s.campo}>
          <span className="muted-small">Detalle (opcional)</span>
          <textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} rows={4} maxLength={4000} />
        </label>
        <label className={s.campo}>
          <span className="muted-small">Prioridad</span>
          <select value={prioridad} onChange={(e) => setPrioridad(e.target.value as Prioridad)}>
            {Object.entries(PRIORIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button className="button button-primary" type="submit" disabled={crear.isPending || titulo.trim().length < 3}>
          {crear.isPending ? "Registrando…" : "Registrar solicitud"}
        </button>
      </form>
    </Modal>
  );
}

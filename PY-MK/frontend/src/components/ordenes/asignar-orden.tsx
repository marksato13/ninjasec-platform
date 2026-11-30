"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";

import { assignWorkOrder, getUsers, type OrdenDetalle } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";
import { mensajeError } from "@/components/ninja-dev/etiquetas";
import { aCampo, aServidor } from "./etiquetas";
import s from "./ordenes.module.css";

export function AsignarOrden({ o, onCambio }: { o: OrdenDetalle; onCambio: (o: OrdenDetalle) => void }) {
  const [quien, setQuien] = useState(o.assigned_to ? String(o.assigned_to) : "");
  const [cuando, setCuando] = useState(aCampo(o.scheduled_for));
  const { data: usuarios = [], error } = useQuery({ queryKey: QK.users(), queryFn: getUsers });
  const tecnicos = usuarios.filter((u) => u.role_code === "collaborator" && u.is_active);
  const asignar = useMutation({
    mutationFn: () => assignWorkOrder(o.id, { assigned_to: Number(quien), scheduled_for: aServidor(cuando) }),
    onSuccess: (v) => { notifySuccess("Orden asignada"); onCambio(v); },
    onError: (e: unknown) => notifyError("No se pudo asignar", mensajeError(e)),
  });
  return (
    <form className={s.fila} style={{ alignItems: "end" }} onSubmit={(e) => { e.preventDefault(); if (!asignar.isPending) asignar.mutate(); }}>
      <label className={s.campo}>
        <span className="muted-small">Responsable</span>
        <select value={quien} onChange={(e) => setQuien(e.target.value)} required>
          <option value="">{error ? "No se pudo cargar el equipo" : "Elige a una persona"}</option>
          {tecnicos.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
      </label>
      <label className={s.campo}>
        <span className="muted-small">Fecha y hora (opcional)</span>
        <input type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} />
      </label>
      <button className="button button-primary" type="submit" disabled={asignar.isPending || !quien}>
        {o.status === "assigned" ? "Reasignar" : "Asignar"}
      </button>
    </form>
  );
}

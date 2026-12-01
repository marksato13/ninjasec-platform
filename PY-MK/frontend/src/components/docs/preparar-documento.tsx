"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { createDocFromTemplate, type PlantillaDocumento, type ProjectDocItem } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser } from "@/lib/auth";
import { QK } from "@/lib/query-keys";

/** El título con el que empieza cada documento generado dice si ya existe. */
const PLANTILLAS: { id: PlantillaDocumento; titulo: string; comercial: boolean }[] = [
  { id: "propuesta", titulo: "Propuesta comercial", comercial: true },
  { id: "cotizacion", titulo: "Cotización del proyecto", comercial: true },
  { id: "acta_inicio", titulo: "Acta de inicio", comercial: false },
  { id: "alcance", titulo: "Alcance del proyecto", comercial: false },
];

/** 35-P-06: prepara un documento con los datos del proyecto, en borrador e interno. */
export function PrepararDocumento({ projectId, docs }: { projectId: number; docs: ProjectDocItem[] }) {
  const qc = useQueryClient();
  const rol = getStoredUser()?.role;
  const esAdmin = rol === "admin" || rol === "super_admin";
  const libres = PLANTILLAS.filter(
    (p) => (esAdmin || !p.comercial) && !docs.some((d) => d.enabled && d.title.startsWith(`${p.titulo}:`)),
  );
  const [elegida, setElegida] = useState("");
  const actual = libres.find((p) => p.id === elegida) ?? libres[0];
  const m = useMutation({
    mutationFn: (p: PlantillaDocumento) => createDocFromTemplate(projectId, p),
    onSuccess: (d) => {
      notifySuccess("Documento preparado", `${d.title}. Complétalo y publícalo.`);
      setElegida("");
      qc.invalidateQueries({ queryKey: QK.projectDocs({ project_id: projectId }) });
    },
    onError: (e) => notifyError("No se pudo preparar", e instanceof Error ? e.message : undefined),
  });
  if (!actual) return null;
  return (
    <form
      className="mb-4 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate(actual.id);
      }}
    >
      <label className="grid min-w-0 flex-1 basis-[220px] gap-1">
        <span className="muted-small">Preparar un documento con los datos del proyecto</span>
        <select value={actual.id} onChange={(e) => setElegida(e.target.value)}>
          {libres.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
        </select>
      </label>
      <button className="button button-secondary" type="submit" disabled={m.isPending}>
        {m.isPending ? "Preparando…" : "Preparar borrador"}
      </button>
    </form>
  );
}

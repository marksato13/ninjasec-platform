"use client";

import { type FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FolderGit2, Plus, Trash2 } from "lucide-react";

import { createProjectRepository, deleteProjectRepository, getProjectRepositories, type RepositorioProyecto } from "@/lib/api";
import { confirmAction, notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser, isAdminRole } from "@/lib/auth";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { QK } from "@/lib/query-keys";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : undefined);

/** Dónde se trabaja el proyecto. El sistema, con sus entornos, se registra al entregarlo. */
export function RepositoriosProyecto({ projectId }: { projectId: number }) {
  const qc = useQueryClient();
  const admin = isAdminRole(getStoredUser()?.role ?? "");
  const q = useQuery({ queryKey: QK.projectRepositories(projectId), queryFn: () => getProjectRepositories(projectId) });
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState({ name: "", url: "" });
  const refrescar = () => qc.invalidateQueries({ queryKey: QK.projectRepositories(projectId) });

  const crear = useMutation({
    mutationFn: () => createProjectRepository(projectId, f),
    onSuccess: () => {
      notifySuccess("Repositorio añadido");
      setF({ name: "", url: "" });
      setAbierto(false);
      return refrescar();
    },
    onError: (e) => notifyError("No se pudo añadir", mensaje(e)),
  });
  const quitar = useMutation({
    mutationFn: (id: number) => deleteProjectRepository(projectId, id),
    onSuccess: refrescar,
    onError: (e) => notifyError("No se pudo quitar", mensaje(e)),
  });
  async function pedirQuitar(r: RepositorioProyecto) {
    if (await confirmAction({ title: "Quitar repositorio", text: `${r.name}. Solo se quita el enlace.`, confirmText: "Quitar" })) quitar.mutate(r.id);
  }

  return (
    <article className="panel">
      <div className="panel-head">
        <h3>Repositorios</h3>
        {admin ? (
          <button className="button button-primary button-sm" type="button" onClick={() => setAbierto(true)}>
            <Plus size={14} aria-hidden="true" /> Añadir
          </button>
        ) : null}
      </div>
      {q.isLoading ? <p className="muted-small">Cargando…</p>
        : q.isError ? <p className="form-error" role="alert">No se pudieron cargar: {mensaje(q.error)}</p>
        : q.data?.length ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {q.data.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-start gap-2 [overflow-wrap:anywhere]">
                  <FolderGit2 size={18} aria-hidden="true" className="mt-1 flex-none" />
                  <span className="min-w-0">
                    <a className="underline" href={r.url} target="_blank" rel="noopener noreferrer">
                      {r.name} <ExternalLink size={12} aria-hidden="true" className="inline" /><span className="sr-only"> (se abre en otra pestaña)</span>
                    </a>
                    <span className="muted-small block">{r.url.replace("https://", "")}</span>
                  </span>
                </span>
                {admin ? (
                  <button className="button button-ghost" type="button" disabled={quitar.isPending} aria-label={`Quitar ${r.name}`} onClick={() => pedirQuitar(r)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={FolderGit2} title="Sin repositorio" description="Añade dónde trabaja el equipo. El cliente no lo ve." />}
      <Modal isOpen={abierto} title="Añadir repositorio" onClose={() => setAbierto(false)}>
        <form className="entity-form" onSubmit={(e: FormEvent) => { e.preventDefault(); crear.mutate(); }}>
          <label>Nombre<input value={f.name} required minLength={2} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>Dirección<input type="url" value={f.url} required maxLength={500} pattern="https://.+" placeholder="https://github.com/…" onChange={(e) => setF({ ...f, url: e.target.value })} /></label>
          <div className="panel-actions">
            <button className="button button-primary" type="submit" disabled={crear.isPending}>{crear.isPending ? "Guardando…" : "Añadir"}</button>
            <button className="button button-ghost" type="button" onClick={() => setAbierto(false)}>Cancelar</button>
          </div>
        </form>
      </Modal>
    </article>
  );
}

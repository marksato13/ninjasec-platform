"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderPlus, Lightbulb, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";

import { DialogoConvertir, DialogoIdea, DialogoPrompt, ESTADOS_IDEA } from "@/components/ideas/dialogos";
import { AvisoModo } from "@/components/dashboard/chip-linea";
import { EmptyState } from "@/components/ui/empty-state";
import { deleteIdea, getIdeas, getServices, type Idea } from "@/lib/api";
import { confirmDelete, notifyError, notifySuccess } from "@/lib/alerts";
import { useLineas } from "@/lib/hooks/use-lineas";
import { QK } from "@/lib/query-keys";
import s from "@/components/proyectos/tarjeta-proyecto.module.css";
import { ListaMarcas } from "@/components/ui/marca-icono";

type Dialogo = { tipo: "idea"; idea?: Idea } | { tipo: "prompt" | "convertir"; idea: Idea } | null;

const COLOR: Record<string, string> = { new: "planning", evaluating: "paused", ready: "active", discarded: "completed" };

export default function IdeasPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: QK.ideas(), queryFn: getIdeas });
  const { data: servicios = [] } = useQuery({ queryKey: QK.services(), queryFn: getServices });
  const { modo, nombre, enModo } = useLineas();
  const [filtro, setFiltro] = useState("");
  const stateFilter = useRef<HTMLSelectElement>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const cerrar = () => setDialogo(null);

  const borrar = useMutation({
    mutationFn: deleteIdea,
    onSuccess: () => notifySuccess("Idea eliminada"),
    onError: (e) => notifyError("No se pudo eliminar", e instanceof Error ? e.message : undefined),
    onSettled: () => qc.invalidateQueries({ queryKey: QK.ideas() }),
  });
  async function eliminar(i: Idea) {
    if (await confirmDelete({ title: `¿Eliminar «${i.title}»?`, text: "No se puede deshacer." })) borrar.mutate(i.id);
  }

  const todas = q.data ?? [];
  const delModo = todas.filter((i) => enModo(i.line_id));
  const visibles = delModo.filter((i) => !filtro || (filtro === "project" ? i.project_id : !i.project_id && i.status === filtro));

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div>
          <h2>Ideas de proyecto</h2>
          <AvisoModo modo={modo} visibles={delModo.length} total={todas.length} />
        </div>
        <button className="button button-primary" type="button" onClick={() => setDialogo({ tipo: "idea" })}>
          <Plus size={14} aria-hidden="true" /> Nueva idea
        </button>
      </div>
      <div className="panel-actions">
        <label className="grid gap-1 text-sm">
          Estado de la idea
          <select ref={stateFilter} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todos los estados</option>
            {Object.entries(ESTADOS_IDEA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            <option value="project">Ya es proyecto</option>
          </select>
        </label>
      </div>
      {q.isLoading ? <div className="state-panel" role="status">Cargando ideas…</div>
        : q.isError ? <p className="form-error" role="alert">No se pudieron cargar las ideas.</p>
        : visibles.length === 0 ? (
          <EmptyState icon={Lightbulb} title={todas.length ? "Ninguna idea con estos filtros" : "Todavía no hay ideas"}
            description={todas.length ? "Cambia el estado o el modo del panel." : "Anota un proyecto posible y prepara su investigación."}
            action={filtro && delModo.length > 0 ? {
              label: "Ver todos los estados",
              onClick: () => {
                setFiltro("");
                stateFilter.current?.focus();
              },
            } : undefined} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibles.map((i) => {
              const servicio = servicios.find((x) => x.id === i.service_id)?.title;
              return (
                <article className={s.tarjeta} data-estado={i.project_id ? "completed" : COLOR[i.status]} key={i.id}>
                  <div className={s.cabecera}>
                    <span className={s.icono}><Lightbulb size={20} aria-hidden="true" /></span>
                    <div className="min-w-0">
                      <h3 className={s.titulo}>{i.title}</h3>
                      <p className={s.cliente}>{i.project_id ? "Ya es proyecto" : ESTADOS_IDEA[i.status]}</p>
                    </div>
                  </div>
                  <div className={s.chips}>
                    {nombre(i.line_id) ? <span className="tag">{nombre(i.line_id)}</span> : null}
                    {servicio ? <span className="tag">{servicio}</span> : null}
                  </div>
                  <p className={s.descripcion}>{i.problem ?? "Problema por completar"}</p>
                  <div className={s.dato}><span className="min-w-0">Tecnologías: <ListaMarcas texto={i.stack ?? "por completar"} /></span></div>
                  <div className={s.pie}>
                    {i.project_id ? (
                      <Link className="button button-secondary button-sm" href={`/dashboard/projects/${i.project_id}`}>Ver proyecto</Link>
                    ) : (
                      <button className="button button-secondary button-sm" type="button" onClick={() => setDialogo({ tipo: "convertir", idea: i })}>
                        <FolderPlus size={14} aria-hidden="true" /> Convertir
                      </button>
                    )}
                    <div className={s.acciones}>
                      <button className={s.accion} type="button" title="Prompt" aria-label={`Prompt de ${i.title}`} onClick={() => setDialogo({ tipo: "prompt", idea: i })}><Sparkles size={18} aria-hidden="true" /></button>
                      {i.project_id ? null : (
                        <>
                          <button className={s.accion} type="button" title="Editar" aria-label={`Editar ${i.title}`} onClick={() => setDialogo({ tipo: "idea", idea: i })}><Pencil size={18} aria-hidden="true" /></button>
                          <button className={`${s.accion} ${s.peligro}`} type="button" title="Eliminar" aria-label={`Eliminar ${i.title}`} disabled={borrar.isPending} onClick={() => eliminar(i)}><Trash2 size={18} aria-hidden="true" /></button>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      {dialogo?.tipo === "idea" ? <DialogoIdea idea={dialogo.idea} onClose={cerrar} /> : null}
      {dialogo?.tipo === "prompt" ? <DialogoPrompt idea={dialogo.idea} onClose={cerrar} /> : null}
      {dialogo?.tipo === "convertir" ? <DialogoConvertir idea={dialogo.idea} onClose={cerrar} /> : null}
    </section>
  );
}

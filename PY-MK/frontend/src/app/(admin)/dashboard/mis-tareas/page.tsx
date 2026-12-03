"use client";

import { ListChecks } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getMe, getProjectTasks, updateMyTaskStatus } from "@/lib/api";
import { CreateTaskDialog } from "./create-task-dialog";
import { notifyError } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";

const STATUS_LABEL: Record<string, string> = {
  pending:     "Pendiente",
  in_progress: "En curso",
  done:        "Hecha",
};

export default function MisTareasPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [showTeam, setShowTeam] = useState(false);
  const [creating, setCreating] = useState(false);
  const me = useQuery({ queryKey: QK.me(), queryFn: getMe });
  const admin = me.data?.role === "admin" || me.data?.role === "super_admin";
  const qc = useQueryClient();

  const mover = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "pending" | "in_progress" | "done" }) =>
      updateMyTaskStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: QK.myTasks() }),
    onError: (e: unknown) =>
      notifyError("No se pudo cambiar el estado", e instanceof Error ? e.message : undefined),
  });

  const { data: assignments = [], isLoading, error } = useQuery({
    queryKey: QK.myTasks(),
    queryFn:  () => getProjectTasks(),
  });

  const tasks = admin && showTeam ? assignments : assignments.filter((task) => task.assigned_user_id === me.data?.id);
  const filtered = tasks.filter((t) =>
    statusFilter ? t.status === statusFilter : true
  );

  const pendingCount    = tasks.filter((t) => t.status === "pending").length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
  const doneCount       = tasks.filter((t) => t.status === "done").length;

  return (
    <section className="page-stack">
      {/* Encabezado */}
      <div className="section-heading">
        <div>
          <h2>Mis tareas</h2>
        </div>
        {admin && <button className="button button-primary" onClick={() => setCreating(true)}>Nueva tarea</button>}
        <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
          {tasks.length} tarea{tasks.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* KPIs */}
      <div className="metrics-grid">
        {[
          { label: "Pendientes", value: pendingCount },
          { label: "En curso",   value: inProgressCount },
          { label: "Hechas",     value: doneCount },
          { label: "Total",      value: tasks.length },
        ].map((kpi) => (
          <article className="metric-card panel" key={kpi.label}>
            <p className="eyebrow">{kpi.label}</p>
            <strong>{kpi.value}</strong>
          </article>
        ))}
      </div>

      {/* Filtro */}
      <div className="panel-actions">
        {admin && (
          <select aria-label="Alcance de las tareas" value={showTeam ? "team" : "mine"} onChange={(e) => setShowTeam(e.target.value === "team")}>
            <option value="mine">Asignadas a mí</option>
            <option value="team">Todas las asignaciones</option>
          </select>
        )}
        <select aria-label="Filtrar por estado" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">Todos los estados</option>
          <option value="pending">Pendientes</option>
          <option value="in_progress">En curso</option>
          <option value="done">Hechas</option>
        </select>
      </div>

      {/* Lista */}
      <article className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Asignaciones</p>
            <h3>Tareas de tus proyectos</h3>
          </div>
        </div>

        {(error || me.error) && <p className="form-error">Error al cargar tareas</p>}

        {isLoading || me.isPending ? (
          <div className="empty-state">Cargando tareas…</div>
        ) : error || me.error ? null : filtered.length === 0 ? (
          <div className="empty-state">
            <ListChecks size={28} style={{ opacity: 0.35, margin: "0 auto 8px", display: "block" }} />
            No tienes tareas{statusFilter ? " con ese estado" : ""} todavía.
          </div>
        ) : (
          <div className="table-like">
            <div className="table-row table-head !grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)_160px_minmax(0,2fr)] max-[900px]:!hidden">
              <span>Tarea</span>
              <span>Proyecto</span>
              <span>Responsable</span>
              <span>Estado</span>
              <span>Descripción</span>
            </div>
            {filtered.map((task) => (
              <div
                className="table-row items-center !grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)_160px_minmax(0,2fr)] max-[900px]:!grid-cols-1"
                key={task.id}
              >
                <span style={{ fontWeight: 600 }}>{task.title}</span>
                <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>{task.project_name}</span>
                <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>{task.assigned_user_name}</span>
                <span>
                  <select
                    aria-label={`Estado de la tarea ${task.title}`}
                    value={task.status}
                    disabled={mover.isPending}
                    onChange={(e) =>
                      mover.mutate({ id: task.id, status: e.target.value as "pending" | "in_progress" | "done" })
                    }
                  >
                    <option value="pending">{STATUS_LABEL.pending}</option>
                    <option value="in_progress">{STATUS_LABEL.in_progress}</option>
                    <option value="done">{STATUS_LABEL.done}</option>
                  </select>
                </span>
                <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>
                  {task.description || "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </article>
      {creating && admin && me.data && <CreateTaskDialog userId={me.data.id} onClose={() => setCreating(false)} />}
    </section>
  );
}

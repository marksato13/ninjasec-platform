"use client";

import { ListChecks } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getMe, getProjectTasks, updateMyTaskStatus } from "@/lib/api";
import { getMyGitHubTasks } from "@/lib/api/projects";
import { CreateTaskDialog } from "./create-task-dialog";
import { notifyError } from "@/lib/alerts";
import { assigneeLabel } from "@/lib/task-assignees";
import { QK } from "@/lib/query-keys";
import { groupGitHubTasksByProject, issueRepository, issueRows, type IssueLinkFilter } from "@/lib/github-task-families";

const SIN_HITO = "Sin hito asignado";

const STATUS_LABEL: Record<string, string> = {
  pending:     "Pendiente",
  in_progress: "En curso",
  done:        "Hecha",
};

export default function MisTareasPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const refreshIssues = useRef<HTMLButtonElement>(null);
  // La consulta de issues solo distingue abiertos y cerrados.
  const internalStatusOnly = statusFilter === "in_progress";
  const [linkFilter, setLinkFilter] = useState<IssueLinkFilter>("all");
  const [projectFilter, setProjectFilter] = useState<number | null>(null);
  const [repositoryFilter, setRepositoryFilter] = useState<number | null>(null);
  const [showTeam, setShowTeam] = useState(false);
  const [creating, setCreating] = useState(false);
  const me = useQuery({ queryKey: QK.me(), queryFn: getMe });
  const admin = me.data?.role === "admin" || me.data?.role === "super_admin";
  const canReadTasks = me.isSuccess && Boolean(me.data.id) && (admin || me.data.role === "collaborator");
  const qc = useQueryClient();

  const mover = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "pending" | "in_progress" | "done" }) =>
      updateMyTaskStatus(id, status),
    onSuccess: async (task) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: QK.myTasks() }),
        qc.invalidateQueries({ queryKey: QK.tracking(task.project_id) }),
        qc.invalidateQueries({ queryKey: QK.portalProjectTasks(task.project_id) }),
      ]);
    },
    onError: (e: unknown) =>
      notifyError("No se pudo cambiar el estado", e instanceof Error ? e.message : undefined),
  });

  const { data: assignments = [], isLoading, error } = useQuery({
    queryKey: QK.myTasks(),
    queryFn:  () => getProjectTasks(),
    enabled: canReadTasks,
  });

  const github = useQuery({
    queryKey: QK.myGitHubTasks(me.data?.id),
    queryFn: getMyGitHubTasks,
    enabled: canReadTasks,
    staleTime: 60_000,
    retry: false,
  });
  // Mantén todas las opciones al cambiar de estado, incluso con cero coincidencias.
  const projects = useMemo(() => {
    const names = new Map<number, string>();
    for (const issue of github.data?.issues ?? []) names.set(issue.project_id, issue.project_name);
    return new Map([...names].sort(([a, left], [b, right]) => left.localeCompare(right, "es") || a - b));
  }, [github.data]);
  const repositories = useMemo(() => {
    const names = new Map<number, string>();
    for (const issue of github.data?.issues ?? []) {
      if (projectFilter !== null && issue.project_id !== projectFilter) continue;
      if (!names.has(issue.repository_id)) names.set(issue.repository_id, issueRepository(issue));
    }
    return names;
  }, [github.data, projectFilter]);
  // Al actualizar, descarta filtros que ya no tienen opciones disponibles.
  if (github.isSuccess && projectFilter !== null && !projects.has(projectFilter)) {
    setProjectFilter(null);
  }
  if (github.isSuccess && repositoryFilter !== null && !repositories.has(repositoryFilter)) {
    setRepositoryFilter(null);
  }
  const groups = useMemo(
    () => groupGitHubTasksByProject(github.data?.issues ?? [], statusFilter, repositoryFilter, linkFilter, projectFilter),
    [github.data, statusFilter, repositoryFilter, linkFilter, projectFilter],
  );
  const partial = Boolean(github.data?.unavailable_repositories);
  const totalIssues = groups.reduce((count, group) => count + group.items.length, 0);

  // Una recarga fallida puede conservar el último perfil y ambas listas en caché.
  if (me.isError || me.isPending) {
    return (
      <section className="page-stack">
        <h2>Mis tareas</h2>
        {me.isError ? (
          <div className="panel" role="alert">
            No pudimos comprobar tu perfil.{" "}
            <button type="button" className="button button-ghost" disabled={me.isFetching}
              onClick={() => void me.refetch()}>Reintentar</button>
          </div>
        ) : <p role="status">Cargando perfil…</p>}
      </section>
    );
  }
  if (!canReadTasks) return null;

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
          {tasks.length} {tasks.length === 1 ? "tarea interna" : "tareas internas"}
        </span>
      </div>

      {/* KPIs */}
      <div className="metrics-grid">
        {[
          { label: "Pendientes", value: pendingCount },
          { label: "En curso",   value: inProgressCount },
          { label: "Hechas",     value: doneCount },
          { label: "Total interno", value: tasks.length },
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
            <option value="team">Todas las tareas internas</option>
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

        {error && <p className="form-error">Error al cargar tareas</p>}

        {isLoading ? (
          <div className="empty-state">Cargando tareas…</div>
        ) : error ? null : filtered.length === 0 ? (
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
                <span>
                  <small className="block tabular-nums text-[var(--muted)]">Tarea #{task.id}</small>
                  <strong className="font-semibold">{task.title}</strong>
                </span>
                <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>{task.project_name}</span>
                <span style={{ color: "var(--muted)", fontSize: "0.82rem", overflowWrap: "anywhere" }}>
                  {admin && showTeam ? assigneeLabel(task.assigned_user_id, task.assigned_user_name) : task.assigned_user_name}
                </span>
                <span>
                  <select
                    aria-label={`Estado de la tarea ${task.id}, ${task.title}`}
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
      <article className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">GitHub</p>
            <h3>Mis issues asignados</h3>
          </div>
          {github.isSuccess && !internalStatusOnly && (
            <span className="muted-small" role="status">
              {totalIssues} {totalIssues === 1 ? "issue" : "issues"}{partial ? " · Parcial" : ""}
            </span>
          )}
          <button ref={refreshIssues} type="button" className="button" disabled={github.isFetching}
            onClick={() => void github.refetch()}>
            Actualizar issues
          </button>
        </div>
        {github.isSuccess && !internalStatusOnly && (repositories.size > 0 || linkFilter !== "all") && (
          <div className="panel-actions">
            {projects.size > 1 && (
              <select
                aria-label="Proyecto de GitHub"
                value={projectFilter ?? ""}
                onChange={(e) => setProjectFilter(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">Todos los proyectos</option>
                {Array.from(projects, ([id, name]) => (
                  <option key={id} value={id}>#{id} · {name}</option>
                ))}
              </select>
            )}
            {repositories.size > 1 && (
              <select
                aria-label="Repositorio de GitHub"
                value={repositoryFilter ?? ""}
                onChange={(e) => setRepositoryFilter(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">Todos los repositorios</option>
                {Array.from(repositories, ([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            )}
            <select
              aria-label="Vínculos de GitHub"
              value={linkFilter}
              onChange={(e) => setLinkFilter(e.target.value as IssueLinkFilter)}
            >
              <option value="all">Todos los issues</option>
              <option value="missing-branch">Sin rama declarada</option>
              <option value="missing-milestone">Sin hito asignado</option>
              <option value="missing-both">Sin hito ni rama declarada</option>
              <option value="complete">Con hito y rama</option>
            </select>
          </div>
        )}
        <div aria-live="polite">
          {github.isFetching && <p>Cargando issues de GitHub…</p>}
          {github.isError && !github.isFetching && (
            <p className="form-error">No se pudieron actualizar los issues de GitHub. Vuelve a intentarlo.</p>
          )}
          {github.isSuccess && !github.isFetching && partial && (
            <p className="form-error">
              No se pudieron consultar todos los repositorios. Los resultados pueden estar incompletos.
            </p>
          )}
          {github.isSuccess && !github.isFetching && internalStatusOnly && (
            <div className="panel-actions">
              <p>«En curso» solo se aplica a las tareas internas. GitHub informa si cada issue está abierto o cerrado.</p>
              <button type="button" className="button" onClick={() => {
                setStatusFilter("");
                refreshIssues.current?.focus();
              }}>Ver todos los estados</button>
            </div>
          )}
          {github.isSuccess && !github.isFetching && !internalStatusOnly && totalIssues === 0 && (
            <p className="empty-state">{partial
              ? "Sin coincidencias en los datos disponibles."
              : "No hay issues asignados para mostrar con este filtro."}</p>
          )}
        </div>
        {!github.isError && !internalStatusOnly && totalIssues > 0 && (
          <div className="tareas-github">
            {groups.map(({ projectId, projectName, milestone, items, done }) => {
              const title = milestone === SIN_HITO ? `Hito «${milestone}»` : milestone ?? SIN_HITO;
              return (
                <section className="tareas-grupo" key={JSON.stringify([projectId, milestone])}>
                  <h4 className="tarea-proyecto"><span>#{projectId}</span> {projectName}</h4>
                  <header>
                    <p className="eyebrow" style={{ margin: 0 }}>{title}</p>
                    <span className="muted-small">{done} de {items.length}{partial ? " · Parcial" : ""}</span>
                  </header>
                  <ul className="tareas-lista">
                    {issueRows(items).map(({ issue, repository, hasVisibleParent }) => (
                      <li
                        className={hasVisibleParent ? "tarea tarea-sub" : "tarea"}
                        key={`${issue.repository_id}-${issue.number}`}
                      >
                        <a className="tarea-titulo" href={issue.url} target="_blank" rel="noopener noreferrer">
                          <span className="muted-small">{repository}#{issue.number}</span> {issue.title}
                        </a>
                        <span className={`badge ${issue.status === "done" ? "badge-approved" : "badge-pending"}`}>
                          {STATUS_LABEL[issue.status]}
                        </span>

                        {/* El padre puede no ser tuyo: entonces esto es contexto,
                            no un enlace que invite a ir a la tarea de otra persona. */}
                        {issue.parent_number != null && (
                          <p className="tarea-meta">
                            Parte de {repository}#{issue.parent_number}
                            {issue.parent_title ? ` · ${issue.parent_title}` : ""}
                          </p>
                        )}

                        {issue.subtasks_total > 0 && (
                          <p className="tarea-progreso">
                            <span className="tarea-barra" aria-hidden="true">
                              <i style={{ width: `${Math.round((issue.subtasks_done / issue.subtasks_total) * 100)}%` }} />
                            </span>
                            {issue.subtasks_total === 1
                              ? (issue.subtasks_done ? "Subtarea cerrada" : "Subtarea pendiente")
                              : `${issue.subtasks_done} de ${issue.subtasks_total} subtareas`}
                          </p>
                        )}

                        <p className="tarea-meta">
                          {issue.project_name}
                          {issue.branch?.trim() ? ` · Rama: ${issue.branch}` : " · Sin rama declarada"}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </article>
      {creating && admin && me.data && <CreateTaskDialog userId={me.data.id} onClose={() => setCreating(false)} />}
    </section>
  );
}

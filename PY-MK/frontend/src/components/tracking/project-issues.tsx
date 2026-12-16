"use client";

import { useId, useState } from "react";
import { ChevronDown, Github } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getMe } from "@/lib/api";
import { getMyGitHubTasks } from "@/lib/api/projects";
import { groupGitHubTasks, ISSUE_STATUS_HELP, issueRows } from "@/lib/github-task-families";
import { QK } from "@/lib/query-keys";

export function ProjectIssues({ projectId }: { projectId: number }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <section className="panel tracking-section min-w-0">
      <h3>
        <button type="button" className="button button-ghost w-full justify-between"
          aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <Github size={17} aria-hidden="true" />
          Mis issues de GitHub
          <ChevronDown size={16} aria-hidden="true" className={open ? "rotate-180" : undefined} />
        </button>
      </h3>
      <div id={panel} hidden={!open} className="pt-3">
        {open && <ProjectIssueList key={projectId} projectId={projectId} />}
      </div>
    </section>
  );
}

export function ProjectIssueList({ projectId }: { projectId: number }) {
  const me = useQuery({ queryKey: QK.me(), queryFn: getMe });
  const allowed = me.isSuccess && Boolean(me.data.id)
    && ["collaborator", "admin", "super_admin"].includes(me.data.role);
  // Compartir la consulta de Mis tareas y filtrar antes de ordenar los parentescos.
  const github = useQuery({
    queryKey: QK.myGitHubTasks(me.data?.id),
    queryFn: getMyGitHubTasks,
    enabled: allowed,
    staleTime: 60_000,
    retry: false,
  });

  if (me.isError || (allowed && github.isError)) {
    const query = me.isError ? me : github;
    return (
      <div role="alert" className="form-error">
        No se pudieron actualizar los issues.{" "}
        <button type="button" className="button button-ghost" disabled={query.isFetching}
          onClick={() => void query.refetch()}>Reintentar</button>
      </div>
    );
  }
  if (me.isSuccess && !allowed) return null;
  if (!allowed || !github.isSuccess) return <p role="status">Consultando tus issues…</p>;

  const partial = github.data.unavailable_repositories > 0;
  const groups = groupGitHubTasks(github.data.issues.filter((issue) => issue.project_id === projectId));
  return (
    <div className="tareas-github min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="muted-small">Solo se muestran tus asignaciones en este proyecto.</p>
        <button type="button" className="button button-ghost" disabled={github.isFetching}
          onClick={() => void github.refetch()}>{github.isFetching ? "Actualizando…" : "Actualizar issues"}</button>
      </div>
      {groups.length > 0 && <p className="muted-small">{ISSUE_STATUS_HELP}</p>}
      {partial && (
        <p role="status" className="muted-small">
          Lectura parcial. No se pudieron consultar todos tus repositorios. Los resultados pueden estar incompletos.
        </p>
      )}
      {!groups.length && !github.isFetching && (
        <p className="muted-small">{partial ? "Sin coincidencias en los datos disponibles."
          : "No hay issues visibles para ti en este proyecto. Si esperabas verlos, revisa tu acceso al repositorio y la configuración de tareas en ninjatech.json."}</p>
      )}
      <IssueGroups groups={groups} partial={partial} />
    </div>
  );
}

export function IssueGroups({
  groups, partial, team = false, filtered = false,
}: {
  groups: ReturnType<typeof groupGitHubTasks>;
  partial: boolean;
  team?: boolean;
  filtered?: boolean;
}) {
  return (
    <>
      {groups.map(({ milestone, items, done }) => (
        <section key={milestone == null ? "none" : `milestone:${milestone}`} className="tareas-grupo min-w-0">
          <header className="flex-wrap">
            <h4 className="eyebrow" style={{ overflowWrap: "anywhere" }}>
              {milestone == null ? "Sin hito asignado" : `Hito «${milestone}»`}
            </h4>
            <span className="muted-small">
              {partial ? "Parcial" : filtered
                ? `${done} ${done === 1 ? "cerrado" : "cerrados"} en la selección`
                : `${done} de ${items.length} ${items.length === 1 ? "cerrado" : "cerrados"}`}
            </span>
          </header>
          <ul className="tareas-lista">
            {issueRows(items).map(({ issue, repository, hasVisibleParent, status }) => (
              <li key={`${issue.repository_id}:${issue.number}`}
                className={hasVisibleParent ? "tarea tarea-sub" : "tarea"}>
                <a className="tarea-titulo" href={issue.url} target="_blank" rel="noopener noreferrer">
                  <span className="muted-small">{repository}#{issue.number}</span> {issue.title}
                </a>
                <span className={`badge ${status.badge} justify-self-start`}>
                  {status.label}
                </span>
                {team && "assignees" in issue && Array.isArray(issue.assignees) && (
                  <p className="tarea-meta">
                    {issue.assignees.length ? (
                      <>
                        <span className="sr-only">Responsables </span>
                        <strong className="text-[var(--text)]">{issue.assignees.map((name) => `@${name}`).join(", ")}</strong>
                      </>
                    ) : <strong className="text-[var(--warning)]">Sin responsable</strong>}
                  </p>
                )}
                {issue.parent_number != null && (
                  <p className="tarea-meta">
                    Parte de {repository}#{issue.parent_number}{issue.parent_title && ` · ${issue.parent_title}`}
                  </p>
                )}
                {issue.subtasks_total > 0 && (
                  <p className="tarea-meta">
                    {issue.subtasks_total === 1
                      ? (issue.subtasks_done ? "Subtarea cerrada" : "Subtarea pendiente")
                      : `${issue.subtasks_done} de ${issue.subtasks_total} subtareas`}
                  </p>
                )}
                <p className="tarea-meta">{issue.branch ? `Rama: ${issue.branch}` : "Sin rama declarada"}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

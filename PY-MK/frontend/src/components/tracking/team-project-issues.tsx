"use client";

import { useId, useMemo, useState } from "react";
import { ChevronDown, RefreshCw, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { getMe } from "@/lib/api";
import { getTeamGitHubTasks, type TeamGitHubTask } from "@/lib/api/projects";
import { groupGitHubTasks, ISSUE_STATUS_HELP, issueRepository } from "@/lib/github-task-families";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { IssueGroups } from "./project-issues";

type Props = { projectId: number; hasRepository: boolean };

export function TeamProjectIssues({ projectId, hasRepository }: Props) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <section className="panel tracking-section min-w-0">
      <h3>
        <button type="button" className="button button-ghost w-full justify-between"
          aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <Users size={17} aria-hidden="true" />
          GitHub del equipo
          <ChevronDown size={16} aria-hidden="true" className={open ? "rotate-180" : undefined} />
        </button>
      </h3>
      <div id={panel} hidden={!open} className="pt-3">
        {open && (hasRepository
          ? <TeamIssueList key={projectId} projectId={projectId} />
          : <p className="muted-small">Vincula un repositorio de GitHub en la ficha del proyecto para ver las asignaciones.</p>)}
      </div>
    </section>
  );
}

export function TeamIssueList({ projectId }: { projectId: number }) {
  const me = useQuery({ queryKey: QK.me(), queryFn: getMe });
  if (me.isError) return (
    <div role="alert" className="form-error">
      No pudimos comprobar tu perfil.{" "}
      <button type="button" className="button button-ghost" disabled={me.isFetching}
        onClick={() => void me.refetch()}>Reintentar</button>
    </div>
  );
  if (!me.isSuccess) return <p role="status">Comprobando tu perfil…</p>;
  const { id, role } = me.data;
  if (!id || (role !== "admin" && role !== "super_admin")) return null;
  return <AssignmentList key={id} projectId={projectId} userId={id} />;
}

function AssignmentList({ projectId, userId }: { projectId: number; userId: number }) {
  const github = useQuery({
    queryKey: QK.teamGitHubTasks(projectId, userId),
    queryFn: ({ signal }) => getTeamGitHubTasks(projectId, signal),
    gcTime: 0,
    retry: false,
  });
  if (github.isError) {
    const denied = github.error instanceof ApiError && [401, 403, 404].includes(github.error.status);
    return (
      <div className="form-error" role="alert">
        {denied ? "Revisa tus permisos para ver las asignaciones del equipo en este proyecto."
          : "No se pudieron consultar las asignaciones del equipo."}{" "}
        <button type="button" className="button button-ghost" disabled={github.isFetching}
          onClick={() => void github.refetch()}>Reintentar</button>
      </div>
    );
  }
  if (!github.isSuccess) return <p role="status">Consultando asignaciones de GitHub…</p>;
  return (
    <div className="tareas-github min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="muted-small">Asignaciones del proyecto en los repositorios a los que tienes acceso.</p>
        <button type="button" className="button button-ghost" disabled={github.isFetching}
          onClick={() => void github.refetch()}>
          <RefreshCw size={16} aria-hidden="true" />{github.isFetching ? "Actualizando…" : "Actualizar equipo"}
        </button>
      </div>
      <AssignmentResults issues={github.data.issues} projectId={projectId}
        partial={github.data.unavailable_repositories > 0} />
    </div>
  );
}

const initialFilters = { owner: "", status: "", milestone: "", repository: "" };

// Los títulos de hitos en GitHub admiten cualquier texto, incluso «Sin hito».
function milestoneKey(name: string | null) {
  return name == null ? "-" : `#${name}`;
}

export function filterAssignments(issues: TeamGitHubTask[], filters: typeof initialFilters) {
  const { owner, status, milestone, repository } = filters;
  const matching = issues.filter((issue) =>
    (!owner || (owner === "-" ? !issue.assignees.length : issue.assignees.includes(owner)))
    && (!milestone || milestoneKey(issue.milestone) === milestone));
  return groupGitHubTasks(matching, status, repository ? Number(repository) : null);
}

function AssignmentResults({ issues, projectId, partial }: {
  issues: TeamGitHubTask[]; projectId: number; partial: boolean;
}) {
  const [selection, setFilters] = useState(initialFilters);
  const { tasks, owners, milestones, repos } = useMemo(() => {
    const tasks = issues.filter((issue) => issue.project_id === projectId);
    const owners = new Set<string>();
    const milestones = new Set<string | null>();
    const repos = new Map<number, string>();
    for (const issue of tasks) {
      for (const login of issue.assignees) owners.add(login);
      milestones.add(issue.milestone);
      repos.set(issue.repository_id, issueRepository(issue));
    }
    return { tasks, owners: [...owners].sort(), milestones: [...milestones].sort(), repos };
  }, [projectId, issues]);

  // Una revocación o lectura parcial puede retirar personas y repositorios.
  // Los selectores no deben ofrecer datos que ya no pertenecen a la respuesta.
  const { owner, milestone, repository } = selection;
  const filters = useMemo(() => ({
    ...selection,
    owner: owner === "-" || owners.includes(owner) ? owner : "",
    milestone: milestones.some((name) => milestoneKey(name) === milestone) ? milestone : "",
    repository: repos.has(Number(repository)) ? repository : "",
  }), [selection, owner, milestone, repository, owners, milestones, repos]);
  const groups = useMemo(() => filterAssignments(tasks, filters), [tasks, filters]);
  const filtered = Object.values(filters).some(Boolean);
  const total = groups.reduce((count, group) => count + group.items.length, 0);
  const select = (key: keyof typeof filters) => ({
    className: "input w-full min-w-0",
    value: filters[key],
    onChange: (event: React.ChangeEvent<HTMLSelectElement>) =>
      setFilters({ ...filters, [key]: event.target.value }),
  });

  return (
    <>
      {partial && (
        <p role="status" className="muted-small border-l-2 border-[var(--warning)] pl-3">
          Lectura parcial. Algunos repositorios no respondieron o aún no tienes acceso.
          Revisa tu cuenta de GitHub y los permisos en la ficha del proyecto.
        </p>
      )}
      {!tasks.length ? (
        <p className="muted-small">{partial ? "Sin asignaciones en los datos disponibles."
          : "Este proyecto aún no tiene issues de GitHub."}</p>
      ) : (
        <>
          <div className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
            <label className="grid min-w-0 gap-1 text-sm">
              Responsable
              <select {...select("owner")}>
                <option value="">Todos</option>
                <option value="-">Sin responsable</option>
                {owners.map((name) => <option key={name} value={name}>@{name}</option>)}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">
              Estado
              <select {...select("status")}>
                <option value="">Todos los estados</option>
                <option value="pending">Pendientes</option>
                <option value="in_progress">En curso</option>
                <option value="done">Cerrados</option>
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">
              Hito
              <select {...select("milestone")}>
                <option value="">Todos los hitos</option>
                {milestones.map((name) =>
                  <option key={milestoneKey(name)} value={milestoneKey(name)}>
                    {name == null ? "Sin hito asignado" : `Hito «${name}»`}
                  </option>)}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">
              Repositorio
              <select {...select("repository")}>
                <option value="">Todos los repositorios</option>
                {[...repos].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="muted-small" role="status">
              {total ? `${total} ${total === 1 ? "issue visible" : "issues visibles"}${partial ? " en los datos disponibles" : ""}`
                : "Sin coincidencias con estos filtros."}
            </p>
            <button type="button" className="button button-ghost" disabled={!filtered}
              onClick={() => setFilters(initialFilters)}>Limpiar filtros</button>
          </div>
          <IssueGroups groups={groups} partial={partial} filtered={filtered} team />
          <p className="muted-small">{ISSUE_STATUS_HELP}</p>
        </>
      )}
    </>
  );
}

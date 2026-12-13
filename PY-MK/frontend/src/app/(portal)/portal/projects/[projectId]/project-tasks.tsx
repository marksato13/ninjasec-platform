import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { getProjectTasks, type ProjectTaskItem } from "@/lib/api/projects";
import { QK } from "@/lib/query-keys";

import styles from "./project-tasks.module.css";

const STATUS_LABELS = new Map([
  ["pending", "Pendientes"],
  ["in_progress", "En curso"],
  ["done", "Hechas"],
]);

const VIEWS = [
  ["list", "Lista"],
  ["board", "Tablero"],
] as const;

function TaskList({ tasks, showStatus = false }: { tasks: ProjectTaskItem[]; showStatus?: boolean }) {
  return (
    <ul className={styles.cards} role="list">
      {tasks.map((task) => (
        <li key={task.id} className={styles.card}>
          <small className="tabular-nums text-[var(--muted)]">Tarea #{task.id}</small>
          <strong>{task.title}</strong>
          {showStatus ? <span className={styles.muted}>Estado: {STATUS_LABELS.get(task.status) ?? task.status}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function TaskBoard({ tasks }: { tasks: ProjectTaskItem[] }) {
  const columns = new Map<string, ProjectTaskItem[]>(Array.from(STATUS_LABELS.keys(), (status) => [status, []]));
  for (const task of tasks) {
    const column = columns.get(task.status);
    if (column) column.push(task);
    else columns.set(task.status, [task]);
  }

  return (
    <div className={styles.board}>
      {Array.from(columns, ([status, items]) => (
        <div key={status} className={styles.column} data-status={status}>
          <h4 className={styles.columnHeading}>
            {STATUS_LABELS.get(status) ?? status}
            <span className={styles.count}>{items.length}</span>
          </h4>
          {items.length ? <TaskList tasks={items} /> : <p className={styles.muted}>Sin tareas</p>}
        </div>
      ))}
    </div>
  );
}

export function ProjectTasks({ projectId }: { projectId: number }) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("list");
  const tasks = useQuery({
    queryKey: QK.portalProjectTasks(projectId),
    queryFn: () => getProjectTasks(projectId),
    refetchInterval: 15_000,
  });

  return (
    <section className={styles.section} aria-labelledby="project-tasks-heading">
      <div className={styles.header}>
        <h3 id="project-tasks-heading">Tareas del proyecto</h3>
        <div className={styles.selector} role="group" aria-label="Vista de tareas">
          {VIEWS.map(([mode, label]) => (
            <button key={mode} type="button" className={`button ${view === mode ? "button-primary" : "button-ghost"}`}
              aria-pressed={view === mode} onClick={() => setView(mode)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {tasks.isPending ? <p role="status" className={styles.muted}>Cargando tareas…</p> :
        tasks.isError ? (
          <p role="alert" className="form-error">
            No se pudieron cargar las tareas.{" "}
            <button type="button" className="button button-ghost" disabled={tasks.isFetching}
              onClick={() => void tasks.refetch()}>
              {tasks.isFetching ? "Cargando…" : "Reintentar"}
            </button>
          </p>
        ) :
        tasks.data.length === 0 ? <p className={styles.muted}>Este proyecto todavía no tiene tareas.</p> :
        view === "board" ? <TaskBoard tasks={tasks.data} /> : <TaskList tasks={tasks.data} showStatus />}
    </section>
  );
}

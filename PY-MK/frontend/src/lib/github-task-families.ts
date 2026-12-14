import type { GitHubTask } from "./api/projects";

const ISSUE_STATUS = {
  pending: { label: "Pendiente", badge: "badge-pending" },
  in_progress: { label: "En curso", badge: "badge-info" },
  done: { label: "Cerrado", badge: "badge-approved" },
} satisfies Record<GitHubTask["status"], { label: string; badge: string }>;

export const ISSUE_STATUS_HELP = "Los issues abiertos figuran en curso con la etiqueta del repositorio («En curso» por defecto). Solo los cierres suman al avance del hito.";

/** El servidor ya construye el enlace al issue. Nunca deducir el repositorio del título. */
export function issueRepository(issue: GitHubTask) {
  const match = /^https:\/\/github\.com\/([a-z0-9-]+\/[a-z0-9._-]+)\/issues\/(\d+)$/i.exec(issue.url);
  return match && match[2] === String(issue.number)
    ? match[1]
    : `Repositorio ${issue.repository_id}`;
}

function keyOf(task: GitHubTask, number = task.number) {
  return `${task.repository_id}:${number}`;
}

/** La sangría solo corresponde a un padre que ya se ve en el mismo hito filtrado. */
export function issueRows(items: GitHubTask[]) {
  const seen = new Set<string>();
  return items.map((issue) => {
    const hasVisibleParent = issue.parent_number != null && seen.has(keyOf(issue, issue.parent_number));
    seen.add(keyOf(issue));
    return { issue, repository: issueRepository(issue), hasVisibleParent, status: ISSUE_STATUS[issue.status] };
  });
}

/** Un hito puede incluir números repetidos en repos distintos y varios niveles. */
export function orderIssueFamilies(tasks: GitHubTask[]): GitHubTask[] {
  const byNumber = [...tasks].sort((a, b) =>
    a.repository_id - b.repository_id || a.number - b.number);
  const visible = new Set(byNumber.map((task) => keyOf(task)));
  const children = new Map<string, GitHubTask[]>();
  const roots: GitHubTask[] = [];

  for (const task of byNumber) {
    const parent = task.parent_number == null ? null : keyOf(task, task.parent_number);
    if (!parent || !visible.has(parent)) {
      // El padre puede quedar fuera por hito, estado o responsable.
      roots.push(task);
      continue;
    }
    const siblings = children.get(parent) ?? [];
    siblings.push(task);
    children.set(parent, siblings);
  }

  roots.sort((a, b) =>
    a.repository_id - b.repository_id
    || (a.parent_number ?? a.number) - (b.parent_number ?? b.number)
    || a.number - b.number);

  const result: GitHubTask[] = [];
  const seen = new Set<string>();
  function visit(task: GitHubTask) {
    const key = keyOf(task);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(task);
    children.get(key)?.forEach(visit);
  }
  roots.forEach(visit);
  // Conserva los elementos aunque la fuente haya devuelto un ciclo.
  byNumber.forEach(visit);
  return result;
}

export type IssueLinkFilter = "all" | "missing-branch" | "missing-milestone" | "missing-both" | "complete";

function matchesLinks(issue: GitHubTask, filter: IssueLinkFilter) {
  const hasBranch = Boolean(issue.branch?.trim());
  const hasMilestone = issue.milestone != null;
  switch (filter) {
    case "missing-branch": return !hasBranch;
    case "missing-milestone": return !hasMilestone;
    case "missing-both": return !hasBranch && !hasMilestone;
    case "complete": return hasBranch && hasMilestone;
    case "all": return true;
  }
}

/** Dos proyectos pueden usar el mismo nombre de hito y números de issue idénticos. */
export function groupGitHubTasksByProject(
  tasks: GitHubTask[],
  statusFilter = "",
  repositoryId: number | null = null,
  linkFilter: IssueLinkFilter = "all",
  projectId: number | null = null,
) {
  const projects = new Map<number, GitHubTask[]>();
  for (const task of tasks) {
    if (projectId !== null && task.project_id !== projectId) continue;
    const issues = projects.get(task.project_id);
    if (issues) issues.push(task);
    else projects.set(task.project_id, [task]);
  }
  return Array.from(projects)
    .sort(([a, left], [b, right]) => left[0].project_name.localeCompare(right[0].project_name, "es") || a - b)
    .flatMap(([id, issues]) =>
      groupGitHubTasks(issues, statusFilter, repositoryId, linkFilter)
        .map((group) => ({ projectId: id, projectName: issues[0].project_name, ...group })));
}

/** La ausencia de fase es un valor propio. Un título de GitHub puede coincidir con la etiqueta de la interfaz. */
export function groupGitHubTasks(
  tasks: GitHubTask[],
  statusFilter = "",
  repositoryId: number | null = null,
  linkFilter: IssueLinkFilter = "all",
) {
  const groups = new Map<string | null, GitHubTask[]>();
  for (const issue of tasks) {
    if (repositoryId !== null && issue.repository_id !== repositoryId) continue;
    if (statusFilter && issue.status !== statusFilter) continue;
    if (!matchesLinks(issue, linkFilter)) continue;
    const milestone = issue.milestone ?? null;
    const group = groups.get(milestone);
    if (group) group.push(issue);
    else groups.set(milestone, [issue]);
  }

  return Array.from(groups, ([milestone, tasks]) => {
    const items = orderIssueFamilies(tasks);
    return { milestone, items, done: items.filter((item) => item.status === "done").length };
  }).sort(({ milestone: a }, { milestone: b }) => {
    if (a === b) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a.localeCompare(b, "es");
  });
}

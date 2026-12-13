import type { GitHubTask } from "./api/projects";

function keyOf(task: GitHubTask, number = task.number) {
  return `${task.repository_id}:${number}`;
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

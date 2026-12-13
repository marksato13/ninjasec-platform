import type { VistaSeguimiento } from "./api/tracking";

// Una lista vacía es definitiva. Solo las respuestas antiguas carecen de referencias.
export function upcomingTasks(view: Pick<VistaSeguimiento, "next_tasks" | "next_up">) {
  return view.next_tasks ?? view.next_up.map((title) => ({ task_id: null, title }));
}

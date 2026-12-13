import type { FaseSeguimiento } from "./api/tracking";

export function phaseProgress(phase: FaseSeguimiento): number | null {
  // Las respuestas antiguas solo incluyen el recuento de tareas.
  const percent = phase.percent ?? (phase.tasks_total > 0
    ? Math.round(100 * phase.tasks_done / phase.tasks_total)
    : null);
  return percent === null ? null : Math.min(100, Math.max(0, percent));
}

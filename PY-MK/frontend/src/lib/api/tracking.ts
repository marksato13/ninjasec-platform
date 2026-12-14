import { request } from "./client";

/**
 * Seguimiento de un proyecto: la misma vista para el cliente y para el especialista.
 * El servidor ya filtra lo que cada quien puede ver; esto solo la pinta.
 */

export type FaseClave = "diagnostico" | "planificacion" | "implementacion" | "transferencia" | "acompanamiento";
export type EstadoFase = "done" | "current" | "todo";
export type TipoAvance = "update" | "milestone" | "phase_change" | "task_done";

export type FaseSeguimiento = {
  key: string; label: string; description: string; state: EstadoFase;
  tasks_total: number; tasks_done: number;
  percent?: number;
  weight?: number;
  source?: "linea" | "manual" | "repo";
};
export type Ahora = { task_id: number; title: string; person: string; phase: string | null };
export type Persona = { name: string; role: string | null; open_tasks: number; done_tasks: number; working_now: boolean };
export type EquipoProyecto = {
  id: number; hostname: string; type: string | null; vendor: string | null; model: string | null; status: string;
};
export type Avance = {
  id: number; kind: TipoAvance; phase: string | null; title: string; body: string | null;
  link_url: string | null; author: string | null; created_at: string; visible_to_client: boolean;
};
export type Candidato = EquipoProyecto & { linked: boolean };

export type PhaseInput = {
  key: string; label: string; description?: string | null;
  enabled?: boolean; weight?: number; percent?: number | null;
};

export type PhaseSettings = Required<PhaseInput> & {
  default_label: string; default_description: string;
  repo_percent: number | null; repo_synced_at: string | null;
};

export type GitHubProgress = {
  github_phases: Record<string, { closed: number; total: number; percent: number }>;
  repositories: { name: string; status: "ok" | "sin_app" | "error"; milestones: number; manifest: boolean }[];
};

export type PhaseSyncResult = GitHubProgress & { phases: PhaseSettings[] };

export type VistaSeguimiento = {
  has_github_repository?: boolean;
  has_client?: boolean;
  can_manage_team?: boolean;
  id: number; name: string; description: string | null; line: "dev" | "infra";
  status: string; phase: FaseClave; paused: boolean; start_date: string | null; end_date: string | null;
  progress_percent: number; tasks_total: number; tasks_done: number;
  phases: FaseSeguimiento[]; now: Ahora[]; next_up: string[];
  next_tasks?: Pick<Ahora, "task_id" | "title">[];
  team: Persona[]; devices: EquipoProyecto[]; updates: Avance[];
  last_activity_at: string | null; can_manage: boolean; candidate_devices: Candidato[] | null;
};

export const getSeguimiento = (id: number) => request<VistaSeguimiento>(`/tracking/projects/${id}`);

export const getPhaseSettings = (id: number, signal?: AbortSignal) =>
  request<PhaseSettings[]>(`/tracking/projects/${id}/phases`, { signal });

export const savePhaseSettings = (id: number, phases: PhaseInput[]) =>
  request<PhaseSettings[]>(`/tracking/projects/${id}/phases`, { method: "PUT", body: JSON.stringify(phases) });

export const getGitHubProgress = (id: number, signal?: AbortSignal) =>
  request<GitHubProgress>(`/tracking/projects/${id}/phases/github`, { signal });

export const syncPhaseSettings = (id: number) =>
  request<PhaseSyncResult>(`/tracking/projects/${id}/phases/sync-github`, { method: "POST" });

export const cambiarFase = (id: number, phase: FaseClave, note?: string | null) =>
  request<VistaSeguimiento>(`/tracking/projects/${id}/phase`, {
    method: "PATCH", body: JSON.stringify({ phase, note: note || null }),
  });

export const publicarAvance = (
  id: number,
  body: { title: string; body?: string | null; kind: "update" | "milestone"; link_url?: string | null; visible_to_client: boolean },
) => request<VistaSeguimiento>(`/tracking/projects/${id}/updates`, { method: "POST", body: JSON.stringify(body) });

export const fijarEquipos = (id: number, device_ids: number[]) =>
  request<VistaSeguimiento>(`/tracking/projects/${id}/devices`, { method: "PUT", body: JSON.stringify({ device_ids }) });

export type ProjectMessage = {
  id: number;
  from_team: boolean;
  body: string;
  created_at: string;
  task_id: number | null;
};

const inboxPath = (id: number) => `/tracking/projects/${id}/inbox`;

export const getProjectMessages = (id: number, before: number | null, signal?: AbortSignal) =>
  request<ProjectMessage[]>(inboxPath(id) + (before === null ? "" : `?before=${before}`), { signal });

export const sendProjectMessage = (id: number, body: string) =>
  request<ProjectMessage>(inboxPath(id), { method: "POST", body: JSON.stringify({ body }) });

export const createProjectMessageTask = (id: number, messageId: number) =>
  request<{ task_id: number }>(`${inboxPath(id)}/${messageId}/task`, { method: "POST" });

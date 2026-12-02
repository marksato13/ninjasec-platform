import type { TechnologyLine } from "@/lib/tecnologias-info";

import { request } from "./client";

export type EstadoModulo = "pending" | "in_progress" | "completed";

export type PlanResumen = {
  id: number; name: string; slug: string; area: string; description: string | null;
  target_certification: string | null; vendor: string | null; exam_code: string | null;
  estimated_hours: number | null; modules_count: number;
  line: string | null; provider: PlanProvider; audience: PlanAudience; has_repository: boolean;
};

export type Modulo = {
  id: number; position: number; title: string; objective: string | null; topics: string | null;
  lab: string | null; estimated_hours: number | null; weight_percent: number | null;
};

export type PlanDetalle = PlanResumen & {
  modules: StudyModuleDetail[];
  repository_url: string | null;
  repository_locked: boolean;
};

export type Inscripcion = {
  id: number; plan_id: number; plan_name: string; exam_code: string | null;
  target_date: string | null; weekly_hours: number | null;
  percent: number; modules_done: number; modules_total: number; hours_done: number; hours_total: number;
};

export type AvanceModulo = Modulo & {
  status: string; hours_spent: number | null; evidence_url: string | null; notes: string | null;
  progress_id: number | null; validated: boolean;
};

export type InscripcionDetalle = Inscripcion & { modules: AvanceModulo[] };

export type FilaEquipo = {
  enrollment_id: number; user_id: number; user_name: string; plan_name: string;
  percent: number; modules_done: number; modules_total: number; pending_validation: number;
};

export const getPlanes = (line?: TechnologyLine) =>
  request<PlanResumen[]>(line ? `/study/plans?line=${line}` : "/study/plans");
export const getPlan = (id: number) => request<PlanDetalle>(`/study/plans/${id}`);
export const inscribirse = (planId: number, body: { target_date?: string | null; weekly_hours?: number | null } = {}) =>
  request<Inscripcion>(`/study/plans/${planId}/enroll`, { method: "POST", body: JSON.stringify(body) });
export const getMisInscripciones = () => request<Inscripcion[]>("/study/me");
export const getMiInscripcion = (id: number) => request<InscripcionDetalle>(`/study/me/${id}`);
export const marcarAvance = (
  enrollmentId: number, moduleId: number,
  body: { status?: EstadoModulo; hours_spent?: number | null; evidence_url?: string | null; notes?: string | null },
) => request<Inscripcion>(`/study/me/${enrollmentId}/modules/${moduleId}`, { method: "PATCH", body: JSON.stringify(body) });
export const getAvanceEquipo = () => request<FilaEquipo[]>("/study/team");
export const validarModulo = (progressId: number) =>
  request<{ id: number; status: string }>(`/study/progress/${progressId}/validate`, { method: "POST" });
export const getDetalleEquipo = (enrollmentId: number) => request<InscripcionDetalle>(`/study/team/${enrollmentId}`);

export type PlanProvider = "fabricante" | "ninjatech";
export type PlanAudience = "colaborador" | "cliente" | "ambos";
export type StudyModuleDetail = Modulo & { resource_url: string | null };
export type RepositoryAccessStatus = "pendiente" | "concedido" | "rechazado";
export type RepositoryAccessDecision = Exclude<RepositoryAccessStatus, "pendiente">;

export type RepositoryAccess = {
  id: number;
  plan_id: number;
  plan_name: string;
  user_id: number;
  user_name: string;
  github_user: string;
  note: string | null;
  status: RepositoryAccessStatus;
  created_at: string;
  resolved_at: string | null;
};

export type PlanUpdate = Partial<{
  line: TechnologyLine | null;
  provider: PlanProvider;
  audience: PlanAudience;
  repository_url: string | null;
}>;

export type PlanAssignment = {
  user_id: number;
  target_date?: string;
  weekly_hours?: number;
};

export const updateStudyPlan = (id: number, body: PlanUpdate) =>
  request<PlanDetalle>(`/study/plans/${id}`, { method: "PATCH", body: JSON.stringify(body) });
export const updateStudyModule = (id: number, resource_url: string | null) =>
  request<StudyModuleDetail>(`/study/modules/${id}`, { method: "PATCH", body: JSON.stringify({ resource_url }) });
export const assignStudyPlan = (id: number, body: PlanAssignment) =>
  request<Inscripcion>(`/study/plans/${id}/assign`, { method: "POST", body: JSON.stringify(body) });
export const requestStudyRepositoryAccess = (id: number, body: { github_user: string; note?: string }) =>
  request<RepositoryAccess>(`/study/plans/${id}/repository-access`, { method: "POST", body: JSON.stringify(body) });
export const getStudyRepositoryRequests = () => request<RepositoryAccess[]>("/study/repository-access");
export const resolveStudyRepositoryAccess = (id: number, status: RepositoryAccessDecision) =>
  request<RepositoryAccess>(`/study/repository-access/${id}`, { method: "PUT", body: JSON.stringify({ status }) });

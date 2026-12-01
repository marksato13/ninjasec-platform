import { request } from "./client";

/** Niveles del colaborador. Solo suma lo que otra persona validó. */

export type Nivel = {
  numero: number;
  nombre: string;
  descripcion: string;
  puntos: number;
  tareas: number;
  skills: number;
  certificaciones: number;
};

export type RequisitoCodigo = "puntos" | "tareas" | "skills" | "certificaciones";

export type Progreso = {
  user_id: number;
  full_name: string;
  is_active: boolean;
  level: Nivel;
  next_level: Nivel | null;
  points: number;
  tasks: number;
  modules: number;
  skills: number;
  certifications: number;
  requirements: { code: RequisitoCodigo; actual: number; meta: number }[];
  can_promote: boolean;
};

export type MiProgreso = Progreso & {
  achievements: { code: string; nombre: string; conseguido: boolean }[];
  reviews: {
    id: number;
    title: string;
    difficulty: number;
    quality: number;
    feedback: string | null;
    points: number;
    created_at: string;
  }[];
  history: { level: number; note: string | null; created_at: string }[];
};

export type TareaPorValidar = {
  task_id: number;
  title: string;
  project_name: string;
  user_id: number;
  full_name: string;
};

export type ValidacionTarea = { difficulty: number; quality: number; feedback: string | null };

export async function getNiveles(): Promise<Nivel[]> {
  return request<Nivel[]>("/growth/levels");
}

export async function getMiProgreso(): Promise<MiProgreso> {
  return request<MiProgreso>("/growth/me");
}

export async function getProgresoEquipo(): Promise<Progreso[]> {
  return request<Progreso[]>("/growth/team");
}

export async function getTareasPorValidar(): Promise<TareaPorValidar[]> {
  return request<TareaPorValidar[]>("/growth/pending-tasks");
}

export async function validarTarea(taskId: number, datos: ValidacionTarea): Promise<void> {
  await request(`/growth/tasks/${taskId}/review`, { method: "POST", body: JSON.stringify(datos) });
}

export async function subirNivel(userId: number): Promise<Progreso> {
  return request<Progreso>(`/growth/team/${userId}/promote`, { method: "POST", body: JSON.stringify({}) });
}

export async function corregirNivel(userId: number, level: number, note: string): Promise<Progreso> {
  return request<Progreso>(`/growth/team/${userId}/level`, { method: "PUT", body: JSON.stringify({ level, note }) });
}

import { request } from "./client";

/** Ideas de proyecto. Solo admins; cada uno ve las de sus líneas. */

export type EstadoIdea = "new" | "evaluating" | "ready" | "discarded";

export type Idea = {
  id: number; title: string; problem: string | null; stack: string | null; prompt: string | null; status: EstadoIdea;
  line_id: number | null; service_id: number | null; project_id: number | null; created_at: string; updated_at: string;
};
export type IdeaDatos = Pick<Idea, "title" | "problem" | "stack" | "prompt" | "status" | "line_id" | "service_id">;
export type IdeaConvertir = { admin_summary?: string | null; repository_url?: string | null; project_type_id: number; service_id?: number | null; area_id?: number | null; client_id?: number | null; name?: string };

const enviar = <T>(ruta: string, method: string, cuerpo?: unknown) =>
  request<T>(`/project-ideas${ruta}`, { method, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });

export const getIdeas = () => request<Idea[]>("/project-ideas");
export const createIdea = (d: IdeaDatos) => enviar<Idea>("", "POST", d);
/** Solo cambia lo que se envía. */
export const updateIdea = (id: number, d: Partial<IdeaDatos>) => enviar<Idea>(`/${id}`, "PUT", d);
export const deleteIdea = (id: number) => enviar<void>(`/${id}`, "DELETE");
export const convertIdea = (id: number, d: IdeaConvertir) => enviar<Idea>(`/${id}/convert`, "POST", d);

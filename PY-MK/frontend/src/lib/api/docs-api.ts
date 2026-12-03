import { request, requestBlob, buildQuery } from "./client";

export type DocTypeItem = { id: number; name: string; scope: string; is_active: boolean; created_at?: string | null };
export type ProjectDocItem = { id: number; project_id: number; doc_type_id: number; title: string; summary?: string | null; github_url?: string | null; preview_md?: string | null; visibility: string; status: string; enabled: boolean; created_by?: number | null; updated_by?: number | null; verified_by?: number | null; verified_at?: string | null; created_at?: string | null; updated_at?: string | null; file_url?: string | null; file_name?: string | null; file_type?: string | null; doc_type_name?: string | null; client_decision?: "approved" | "changes_requested" | null; client_decision_note?: string | null; client_decision_by?: number | null; client_decision_at?: string | null };

export const DOCX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MAX_PROJECT_DOC_BYTES = 10 * 1024 * 1024;

export function projectDocDownloadPath(id: number): string {
  return `/project-docs/${id}/download`;
}

export function uploadProjectDocFile(id: number, file: File): Promise<ProjectDocItem> {
  const body = new FormData();
  // Algunos sistemas no asignan el MIME de Word al seleccionar un .docx.
  body.append("file", file.slice(0, file.size, DOCX_MIME_TYPE), file.name);
  return request<ProjectDocItem>(`/project-docs/${id}/file`, { method: "POST", body, redirect: "error" });
}

export function getProjectDocFile(id: number): Promise<Blob> {
  return requestBlob(projectDocDownloadPath(id));
}

export async function getDocTypes(): Promise<DocTypeItem[]> { return request<DocTypeItem[]>("/doc-types"); }
export async function createDocType(payload: { name: string; scope: string; is_active?: boolean }): Promise<DocTypeItem> { return request<DocTypeItem>("/doc-types", { method: "POST", body: JSON.stringify(payload) }); }
export async function updateDocType(id: number, payload: { name?: string | null; scope?: string | null; is_active?: boolean | null }): Promise<DocTypeItem> { return request<DocTypeItem>(`/doc-types/${id}`, { method: "PUT", body: JSON.stringify(payload) }); }

export async function getProjectDocs(params?: { project_id?: number | null; status?: string | null; visibility?: string | null; client_id?: number | null }): Promise<ProjectDocItem[]> { return request<ProjectDocItem[]>(`/project-docs${buildQuery({ ...params })}`); }
export async function createProjectDoc(payload: { project_id: number; doc_type_id: number; title: string; summary?: string | null; github_url?: string | null; preview_md?: string | null; visibility?: string; status?: string; enabled?: boolean }): Promise<ProjectDocItem> { return request<ProjectDocItem>("/project-docs", { method: "POST", body: JSON.stringify(payload) }); }
export async function updateProjectDoc(id: number, payload: { title?: string | null; summary?: string | null; github_url?: string | null; preview_md?: string | null; visibility?: string | null; status?: string | null; enabled?: boolean | null }): Promise<ProjectDocItem> { return request<ProjectDocItem>(`/project-docs/${id}`, { method: "PUT", body: JSON.stringify(payload) }); }
export async function toggleProjectDoc(id: number, enabled: boolean): Promise<ProjectDocItem> { return request<ProjectDocItem>(`/project-docs/${id}/toggle`, { method: "POST", body: JSON.stringify({ enabled }) }); }

/** C1: el cliente aprueba un documento o pide cambios (con motivo). */
export async function decideProjectDoc(id: number, decision: "approved" | "changes_requested", note?: string | null): Promise<ProjectDocItem> { return request<ProjectDocItem>(`/project-docs/${id}/client-decision`, { method: "POST", body: JSON.stringify({ decision, note: note ?? null }) }); }

export type PlantillaDocumento = "propuesta" | "alcance" | "acta_inicio" | "cotizacion";

/** Prepara el documento en borrador e interno. 409 si ya existe o si falta de dónde sacarlo. */
export async function createDocFromTemplate(project_id: number, template: PlantillaDocumento): Promise<ProjectDocItem> { return request<ProjectDocItem>("/project-docs/from-template", { method: "POST", body: JSON.stringify({ project_id, template }) }); }

import { request } from "./client";

/**
 * Levantamiento de requisitos por versiones.
 *
 * El equipo escribe un borrador, un admin lo envía y el cliente lo aprueba u
 * observa entero. Enviada, la versión no se edita (409): el cambio va en la
 * siguiente, que nace como copia. El cliente nunca recibe borradores ni
 * `source_note`. No confundir con `/project-requirements` (habilidades).
 */
export type TipoRequisito = "funcional" | "no_funcional" | "regla" | "fuera";
export type PrioridadRequisito = "imprescindible" | "despues";
export type EstadoVersion = "borrador" | "enviado" | "aprobado" | "observado";

export type Requisito = {
  id: number;
  code: string;
  kind: TipoRequisito;
  title: string;
  detail: string | null;
  priority: PrioridadRequisito;
  position: number;
  /** Solo equipo. */
  source_note?: string | null;
};

export type VersionRequisitos = {
  id: number;
  number: number;
  status: EstadoVersion;
  summary: string | null;
  client_note: string | null;
  sent_at: string | null;
  decided_at: string | null;
  items: Requisito[];
};

export type VistaRequisitos = {
  project_id: number;
  can_write: boolean;
  can_send: boolean;
  can_decide: boolean;
  approved_number: number | null;
  approval?: {
    phase: string;
    representative_assigned: boolean;
    status: "unassigned" | "pending" | "approved";
  } | null;
  /** De la más nueva a la más antigua. */
  versions: VersionRequisitos[];
};

export type RequirementApprovalSelection = {
  phase: string | null;
  representative_id: number | null;
};

export type RequirementApprovalConfig = RequirementApprovalSelection & {
  candidates: { id: number; name: string }[];
  phases: { key: string; label: string }[];
};

export type RequisitoInput = {
  kind: TipoRequisito;
  title: string;
  detail: string | null;
  priority: PrioridadRequisito;
  source_note: string | null;
};

const BASE = "/requirements";
const enviar = (ruta: string, method: string, cuerpo?: unknown) =>
  request<VistaRequisitos>(`${BASE}${ruta}`, { method, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });

export const getRequisitos = (projectId: number) => request<VistaRequisitos>(`${BASE}/projects/${projectId}`);
export const getRequirementApproval = (projectId: number, signal?: AbortSignal) =>
  request<RequirementApprovalConfig>(`${BASE}/projects/${projectId}/approval`, { signal });
export const saveRequirementApproval = (projectId: number, selection: RequirementApprovalSelection) =>
  request<RequirementApprovalConfig>(`${BASE}/projects/${projectId}/approval`, {
    method: "PUT",
    body: JSON.stringify(selection),
  });
export const abrirVersionRequisitos = (projectId: number) => enviar(`/projects/${projectId}/versions`, "POST", {});
export const editarResumenRequisitos = (versionId: number, summary: string | null) => enviar(`/versions/${versionId}`, "PUT", { summary });
export const quitarBorradorRequisitos = (versionId: number) => enviar(`/versions/${versionId}`, "DELETE");
export const enviarRequisitos = (versionId: number) => enviar(`/versions/${versionId}/send`, "POST");
export const decidirRequisitos = (versionId: number, decision: "aprobado" | "observado", note: string | null) =>
  enviar(`/versions/${versionId}/decision`, "POST", { decision, note });
export const crearRequisito = (versionId: number, payload: RequisitoInput) => enviar(`/versions/${versionId}/items`, "POST", payload);
/** El tipo no cambia: su prefijo forma parte del código. */
export const editarRequisito = (itemId: number, payload: Omit<RequisitoInput, "kind">) => enviar(`/items/${itemId}`, "PUT", payload);
export const quitarRequisito = (itemId: number) => enviar(`/items/${itemId}`, "DELETE");

import { request } from "./client";

/** Accesos por persona y por línea (37-P). Contrato: DOCUMENTOS/PLANIFICACION/37-ACCESOS-GRANULARES.md */

export type NivelAcceso = "none" | "read" | "write";
export type OrigenAcceso = "role" | "family" | "line" | "user";

export interface ModuloAcceso {
  code: string;
  label: string;
  group: string;
  family: "sec" | "dev" | null;
  roles: string[];
}

export interface CapacidadAcceso {
  code: string;
  label: string;
  description: string;
  module: string;
  roles: string[];
}

export interface LineaAcceso {
  id: number;
  name: string;
  family: string | null;
  policies: Record<string, NivelAcceso>;
}

export interface NivelEfectivo {
  level: NivelAcceso;
  source: OrigenAcceso;
  override: NivelAcceso | null;
}

export interface CapacidadEfectiva {
  granted: boolean;
  source: "role" | "user";
  override: boolean | null;
}

export interface PersonaAcceso {
  user_id: number;
  full_name: string;
  email: string;
  role_code: string;
  is_active: boolean;
  line_ids: number[];
  modules: Record<string, NivelEfectivo>;
  module_expirations?: Record<string, string>;
  capabilities: Record<string, CapacidadEfectiva>;
  permission_expirations?: Record<string, string>;
}

export interface MatrizAccesos {
  levels: NivelAcceso[];
  modules: ModuloAcceso[];
  capabilities: CapacidadAcceso[];
  lines: LineaAcceso[];
  users: PersonaAcceso[];
}

export interface CambioAccesoPersona {
  modules?: Record<string, NivelAcceso | null>;
  module_expirations?: Record<string, string | null>;
  capabilities?: Record<string, boolean | null>;
  permission_expirations?: Record<string, string | null>;
}

export interface MiAcceso {
  role: string;
  modules: Record<string, NivelAcceso>;
  /** Ruta del menú (/dashboard/leads) → nivel del módulo al que pertenece. */
  menus: Record<string, NivelAcceso>;
  capabilities: string[];
}

export const getMatrizAccesos = () => request<MatrizAccesos>("/module-access/matrix");

export const updateAccesoPersona = (userId: number, cambio: CambioAccesoPersona) =>
  request<PersonaAcceso>(`/module-access/${userId}/levels`, { method: "PUT", body: JSON.stringify(cambio) });

export const updateAccesoLinea = (lineId: number, policies: Record<string, "read" | "none" | null>) =>
  request<LineaAcceso>(`/module-access/lines/${lineId}`, { method: "PUT", body: JSON.stringify({ policies }) });

export const getMiAcceso = () => request<MiAcceso>("/module-access/me");

export interface AccessTemplate {
  id: string;
  version: number;
  label: string;
}

export interface AccessTemplatePreview {
  version: number;
  revision: string;
  changes: Array<{
    kind: "module" | "capability";
    code: string;
    label: string;
    before: NivelAcceso | boolean;
    after: NivelAcceso | boolean;
    previous_override: NivelAcceso | boolean | null;
  }>;
}

export const getAccessTemplates = () => request<AccessTemplate[]>("/module-access/templates");

export const previewAccessTemplate = (userId: number, templateId: string) =>
  request<AccessTemplatePreview>(`/module-access/${userId}/templates/${templateId}`);

export const applyAccessTemplate = (userId: number, templateId: string, preview: AccessTemplatePreview) =>
  request<PersonaAcceso>(`/module-access/${userId}/templates/${templateId}`, {
    method: "PUT", body: JSON.stringify({ version: preview.version, revision: preview.revision }),
  });

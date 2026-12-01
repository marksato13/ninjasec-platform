import { request } from "./client";

/** Líneas de negocio y a quién se asignan. Solo el super_admin las gestiona. */

export type FamiliaLinea = "sec" | "dev" | null;

export type LineaNegocio = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  family: FamiliaLinea;
  is_active: boolean;
};

export type AccesoLinea = {
  user_id: number;
  full_name: string;
  email: string;
  role_code: string;
  is_active: boolean;
  /** El super_admin las tiene todas, sin asignación. */
  all_lines: boolean;
  line_ids: number[];
};

export type MotivoAlcance = "proyecto" | "orden" | "ticket" | "revision" | "auditoria" | "linea";

export type AlcanceUsuario = {
  user_id: number;
  /** Super admin y admins con todas las líneas. */
  all_clients: boolean;
  clients: { id: number; company_name: string; reasons: MotivoAlcance[] }[];
};

export async function getAlcanceUsuario(userId: number): Promise<AlcanceUsuario> {
  return request<AlcanceUsuario>(`/business-lines/access/${userId}/clients`);
}

/** Las líneas encendidas de quien pregunta. */
export async function getMisLineas(): Promise<LineaNegocio[]> {
  return request<LineaNegocio[]>("/business-lines/me");
}

export async function getLineas(): Promise<LineaNegocio[]> {
  return request<LineaNegocio[]>("/business-lines/");
}

export async function createLinea(datos: { code: string; name: string; description?: string | null; family: FamiliaLinea }): Promise<LineaNegocio> {
  return request<LineaNegocio>("/business-lines/", { method: "POST", body: JSON.stringify(datos) });
}

export async function updateLinea(id: number, datos: Partial<Pick<LineaNegocio, "name" | "description" | "family" | "is_active">>): Promise<LineaNegocio> {
  return request<LineaNegocio>(`/business-lines/${id}`, { method: "PATCH", body: JSON.stringify(datos) });
}

export async function cargarCatalogoLineas(): Promise<LineaNegocio[]> {
  return request<LineaNegocio[]>("/business-lines/catalog", { method: "POST" });
}

export async function getAccesosLineas(): Promise<AccesoLinea[]> {
  return request<AccesoLinea[]>("/business-lines/access");
}

export async function setAccesoLineas(userId: number, lineIds: number[]): Promise<AccesoLinea> {
  return request<AccesoLinea>(`/business-lines/access/${userId}`, { method: "PUT", body: JSON.stringify({ line_ids: lineIds }) });
}

export type Clasificado = {
  entity: "client" | "project" | "service" | "lead" | "request" | "ticket" | "application";
  id: number;
  name: string;
  line_ids: number[];
};

export async function getClasificacion(): Promise<Clasificado[]> {
  const [datos, postulaciones] = await Promise.all([
    request<Clasificado[]>("/business-lines/classification"),
    request<Omit<Clasificado, "entity">[]>("/business-lines/classification/applications"),
  ]);
  return [...datos, ...postulaciones.map((p) => ({ ...p, entity: "application" as const }))];
}

export async function clasificarPorLinea(entity: Clasificado["entity"], id: number, lineIds: number[]): Promise<Clasificado> {
  const ruta = entity === "application" ? "applications" : entity;
  const dato = await request<Omit<Clasificado, "entity">>(`/business-lines/classification/${ruta}/${id}`, { method: "PUT", body: JSON.stringify({ line_ids: lineIds }) });
  return { ...dato, entity };
}

// ── Módulos por persona ──────────────────────────────────────────────────────
export type ModuloPersona = { code: string; label: string; roles: string[] };
export type AccesoModulos = {
  user_id: number;
  full_name: string;
  email: string;
  role_code: string;
  is_active: boolean;
  /** Códigos de los módulos apagados. */
  blocked: string[];
  /** Sin acceso por no ser de sus líneas. */
  by_line: string[];
};
export const getAccesosModulos = () => request<{ modules: ModuloPersona[]; users: AccesoModulos[] }>("/module-access");
export const setModulosApagados = (userId: number, blocked: string[]) =>
  request<AccesoModulos>(`/module-access/${userId}`, { method: "PUT", body: JSON.stringify({ blocked }) });

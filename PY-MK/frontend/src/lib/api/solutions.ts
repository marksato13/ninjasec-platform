import { request } from "./client";

/** Soluciones: juntan proyectos y posibles clientes del mismo tipo. Solo admins. */

export type ProyectoDeSolucion = { id: number; name: string; status: string; client_id: number | null; client_name: string | null };
export type PosibleCliente = { id: number; company_name: string | null; contact_name: string; status: string };

export type Solucion = {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
  projects: ProyectoDeSolucion[];
  prospects: PosibleCliente[];
};

export type SolucionDatos = { name: string; description?: string | null; is_active?: boolean };
export type PosibleClienteDatos = { contact_name: string; company_name?: string; email?: string; phone?: string; message?: string };
export type ProyectosRelacionadosData = { same_client: ProyectoDeSolucion[]; by_solution: Solucion[] };

export const getSolutions = () => request<Solucion[]>("/solutions");

export const createSolution = (d: SolucionDatos) =>
  request<Solucion>("/solutions", { method: "POST", body: JSON.stringify(d) });

export const updateSolution = (id: number, d: SolucionDatos) =>
  request<Solucion>(`/solutions/${id}`, { method: "PUT", body: JSON.stringify(d) });

export const setSolutionItems = (id: number, d: { project_ids: number[]; lead_ids: number[] }) =>
  request<Solucion>(`/solutions/${id}/items`, { method: "PUT", body: JSON.stringify(d) });

export const createProspect = (id: number, d: PosibleClienteDatos) =>
  request<Solucion>(`/solutions/${id}/prospects`, { method: "POST", body: JSON.stringify(d) });

export const getRelatedProjects = (projectId: number) =>
  request<ProyectosRelacionadosData>(`/solutions/related/${projectId}`);

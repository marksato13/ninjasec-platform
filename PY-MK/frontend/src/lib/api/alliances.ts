import { request } from "./client";

export type AllianceProject = {
  can_manage: boolean;
  partners: { id: number; name: string }[];
  assignments: { id: number; partner_id: number; partner_name: string }[];
  deliveries: { id: number; title: string; assignment_id: number; shared: boolean }[];
  settlements: { id: number; concept: string; amount_minor: number; currency: string; assignment_id: number }[];
};

const projectPath = (id: number) => `/alliances/projects/${id}`;

export function getAllianceProject(id: number, signal: AbortSignal) {
  return request<AllianceProject>(projectPath(id), { signal, cache: "no-store" });
}

export function saveAllianceData(path: string, payload: Record<string, string | number | boolean>) {
  return request<unknown>(path, { method: "POST", body: JSON.stringify(payload) });
}

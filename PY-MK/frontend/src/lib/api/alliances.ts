import { request } from "./client";

export type AllianceProject = {
  can_manage: boolean;
  can_view_finances: boolean;
  partners: { id: number; name: string }[];
  assignments: { id: number; partner_id: number; partner_name: string }[];
  deliveries: { id: number; title: string; assignment_id: number; shared: boolean }[];
  settlements: { id: number; concept: string; amount_minor: number; currency: string; assignment_id: number }[];
};

export function getAllianceProjects(signal: AbortSignal) {
  return request<{
    id: number;
    name: string;
    assignments_count?: number;
    own_deliveries_count?: number;
    shared_deliveries_count?: number;
  }[]>("/alliances/projects?with_counts=true", { signal, cache: "no-store" });
}

const projectPath = (id: number) => `/alliances/projects/${id}`;

export function getAllianceProject(id: number, signal: AbortSignal) {
  return request<AllianceProject>(projectPath(id), { signal, cache: "no-store" });
}

export function saveAllianceData(path: string, payload: Record<string, string | number | boolean>) {
  return request<unknown>(path, { method: "POST", body: JSON.stringify(payload) });
}

export type ProfitAgreement = {
  period: string;
  currency: "PEN" | "USD";
  rule: "percent" | "contributions";
  income_minor: number;
  shares: { partner_id: number; contribution_minor: number; basis_points: number }[];
  costs: { reference: string; partner_id: number; amount_minor: number }[];
};

export type ProfitRecord = {
  id: number;
  version: number;
  period: string;
  currency: ProfitAgreement["currency"];
  status: "draft" | "confirmed";
  agreement?: ProfitAgreement;
  net_minor?: number;
  allocations: { partner_id: number; contribution_minor: number; cost_minor: number; payout_minor: number }[];
};

export function getProjectProfit(id: number, signal: AbortSignal) {
  return request<ProfitRecord[]>(`${projectPath(id)}/profit`, { signal, cache: "no-store" });
}

export function createProfitAgreement(id: number, agreement: ProfitAgreement) {
  return request<unknown>(`${projectPath(id)}/profit/agreements`, { method: "POST", body: JSON.stringify(agreement) });
}

export function confirmProfitAgreement(projectId: number, id: number) {
  return request<unknown>(`${projectPath(projectId)}/profit/${id}/confirm`, { method: "POST" });
}

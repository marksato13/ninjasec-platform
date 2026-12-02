import type { EvidenceStep } from "@/lib/labels";
import { request } from "./client";

export type ProjectEvidenceInput = {
  kind: EvidenceStep;
  title: string;
  url: string;
  tool: string | null;
  requirement_code: string | null;
  client_visible: boolean;
};

type ClientEvidence = Omit<ProjectEvidenceInput, "client_visible"> & { id: number };

export type TeamEvidence = ClientEvidence & { client_visible: boolean; can_edit: boolean };
export type ProjectEvidence = ClientEvidence | TeamEvidence;

export type ProjectEvidenceView = {
  can_add: boolean;
  can_share: boolean;
  items: ProjectEvidence[];
};

const evidencePath = (projectId: number) => `/projects/${projectId}/evidence`;

export const getProjectEvidence = (projectId: number, signal?: AbortSignal) =>
  request<ProjectEvidenceView>(evidencePath(projectId), { signal });

export const createProjectEvidence = (projectId: number, payload: ProjectEvidenceInput) =>
  request<ProjectEvidenceView>(evidencePath(projectId), { method: "POST", body: JSON.stringify(payload) });

export const updateProjectEvidence = (projectId: number, id: number, payload: ProjectEvidenceInput) =>
  request<ProjectEvidenceView>(`${evidencePath(projectId)}/${id}`, { method: "PUT", body: JSON.stringify(payload) });

export const deleteProjectEvidence = (projectId: number, id: number) =>
  request<ProjectEvidenceView>(`${evidencePath(projectId)}/${id}`, { method: "DELETE" });

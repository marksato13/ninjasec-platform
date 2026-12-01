import { request } from "./client";
import type { WorkflowPhase } from "@/lib/labels";

export type WorkflowFormality = "basica" | "media" | "alta";
export type WorkflowStatus = "draft" | "published" | "retired";

export type WorkflowStepInput = {
  code: string;
  title: string;
  phase: WorkflowPhase;
  required: boolean;
  closure_rule: string;
  evidence: string | null;
};

export type WorkflowTemplateInput = {
  name: string;
  summary: string | null;
  formality: WorkflowFormality;
  service_id: number | null;
  steps: WorkflowStepInput[];
};

export type WorkflowTemplate = Omit<WorkflowTemplateInput, "steps"> & {
  id: number;
  code: string;
  version: number;
  status: WorkflowStatus;
  updated_at: string;
  steps: (WorkflowStepInput & { id: number; position: number })[];
};

export type RepositoryFolder = {
  path: string;
  purpose: string;
  phase: WorkflowPhase;
  roles: string[];
  required: boolean;
  example: string | null;
};

export type RepositoryStructure = {
  code: string;
  version: number;
  name: string;
  family: "dev" | "sec";
  summary: string;
  stack: string[];
  when_to_use: string;
  folders: RepositoryFolder[];
};

const base = "/workflow-templates";

export const getWorkflowTemplates = () => request<WorkflowTemplate[]>(base);
export const getRepositoryStructures = () => request<RepositoryStructure[]>(`${base}/stacks`);
export const importWorkflowCatalog = () => request<WorkflowTemplate[]>(`${base}/catalog`, { method: "POST" });

export const createWorkflowTemplate = (data: WorkflowTemplateInput & { code: string }) =>
  request<WorkflowTemplate>(base, { method: "POST", body: JSON.stringify(data) });

export const updateWorkflowTemplate = (id: number, data: WorkflowTemplateInput) =>
  request<WorkflowTemplate>(`${base}/${id}`, { method: "PUT", body: JSON.stringify(data) });

export const openWorkflowVersion = (id: number) =>
  request<WorkflowTemplate>(`${base}/${id}/versions`, { method: "POST" });

export const publishWorkflowVersion = (id: number) =>
  request<WorkflowTemplate>(`${base}/${id}/publish`, { method: "POST" });

export const retireWorkflowVersion = (id: number) =>
  request<WorkflowTemplate>(`${base}/${id}/retire`, { method: "POST" });

export const deleteWorkflowDraft = (id: number) =>
  request<void>(`${base}/${id}`, { method: "DELETE" });

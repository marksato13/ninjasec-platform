import type { FaseClave } from "./tracking";
import { request } from "./client";

export type PlanFormality = "basica" | "media" | "alta";
export type PlanStepStatus = "pending" | "in_progress" | "blocked" | "done" | "skipped";

export type PlanStepInput = {
  id?: number;
  title: string;
  phase: FaseClave;
  required: boolean;
  closure_rule: string;
  evidence: string | null;
};

export type PlanStep = PlanStepInput & {
  id: number;
  position: number;
  owner_user_id: number | null;
  owner_name: string | null;
  due_at: string | null;
  status: PlanStepStatus;
  approval_blocked?: boolean;
  blocked_reason: string | null;
  exception_reason: string | null;
  note: string | null;
  evidence_doc_id: number | null;
  evidence_title: string | null;
  evidence_ref: string | null;
  closed_at: string | null;
};

export type ProjectPlan = {
  id: number;
  revision: number;
  formality_level: PlanFormality;
  edit_version: number;
  status: "draft" | "approved" | "superseded";
  template_version_id: number | null;
  approved_at: string | null;
  steps: PlanStep[];
};

type NextPlanAction = Pick<PlanStep, "title" | "phase" | "status" | "owner_name" | "due_at" | "blocked_reason" | "closure_rule"> & {
  step_id: number;
  overdue: boolean;
  missing: ("owner" | "due" | "evidence")[];
};

export type ProjectPlanView = {
  can_manage: boolean;
  phase: FaseClave;
  approved: ProjectPlan | null;
  draft: ProjectPlan | null;
  next_action: NextPlanAction | null;
  required_total: number;
  required_closed: number;
};

type DraftInput = {
  edit_version: number;
  formality_level: PlanFormality;
  steps: PlanStepInput[];
};

export type PlanStepAssignment = Pick<PlanStep, "owner_user_id" | "due_at">;

export type PlanStepStatusInput = {
  status: PlanStepStatus;
  reason?: string;
  note?: string | null;
  evidence_doc_id?: number | null;
};

const planPath = (projectId: number) => `/projects/${projectId}/plan`;

export function getProjectPlan(projectId: number, signal?: AbortSignal) {
  return request<ProjectPlanView>(planPath(projectId), { signal });
}

export function openPlanDraft(projectId: number, templateVersionId: number | null = null) {
  return request<ProjectPlanView>(`${planPath(projectId)}/draft`, {
    method: "POST",
    body: JSON.stringify({ template_version_id: templateVersionId }),
  });
}

export function savePlanDraft(projectId: number, draft: DraftInput) {
  return request<ProjectPlanView>(`${planPath(projectId)}/draft`, {
    method: "PUT",
    body: JSON.stringify(draft),
  });
}

export function approvePlanDraft(projectId: number, editVersion: number) {
  return request<ProjectPlanView>(`${planPath(projectId)}/draft/approve`, {
    method: "POST",
    body: JSON.stringify({ edit_version: editVersion }),
  });
}

export function discardPlanDraft(projectId: number) {
  return request<ProjectPlanView>(`${planPath(projectId)}/draft`, { method: "DELETE" });
}

export function assignPlanStep(projectId: number, stepId: number, assignment: PlanStepAssignment) {
  return request<ProjectPlanView>(`${planPath(projectId)}/steps/${stepId}/assignment`, {
    method: "PUT",
    body: JSON.stringify(assignment),
  });
}

export function changePlanStepStatus(projectId: number, stepId: number, change: PlanStepStatusInput) {
  return request<ProjectPlanView>(`${planPath(projectId)}/steps/${stepId}/status`, {
    method: "POST",
    body: JSON.stringify(change),
  });
}

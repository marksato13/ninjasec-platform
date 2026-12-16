import { downloadFile, request } from "./client";

export const AUDIT_FRAMEWORKS = ["cobit_2019", "iso_27001", "iso_19011", "custom"] as const;
export const AUDIT_TYPES = ["internal", "external", "certification", "follow_up"] as const;

export type AuditCreate = {
  client_id: number;
  title: string;
  objective: string | null;
  scope: string | null;
  framework: typeof AUDIT_FRAMEWORKS[number];
  audit_type: typeof AUDIT_TYPES[number];
  lead_auditor_id: number;
  planned_start: string | null;
  planned_end: string | null;
};

export type Audit = AuditCreate & {
  id: number;
  code: string;
  client_name: string | null;
  lead_auditor_name: string | null;
  status: "planned" | "in_progress" | "reporting" | "closed";
};

export function getAudits() {
  return request<Audit[]>("/audits/");
}

export function createAudit(payload: AuditCreate) {
  return request<Audit>("/audits/", { method: "POST", body: JSON.stringify(payload) });
}

export function downloadAuditPlan(audit: Pick<Audit, "id" | "code">) {
  return downloadFile(`/audits/${audit.id}/plan-pdf`, `plan_${audit.code}.pdf`);
}

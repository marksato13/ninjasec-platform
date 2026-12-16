import { request } from "./client";

export type Applicability = "applicable" | "not_applicable";
export type ImplementationStatus = "not_implemented" | "planned" | "partial" | "implemented";

export type ControlStatus = {
  control_id: number;
  code: string;
  parent_code: string;
  category: string;
  title: string;
  applicability: Applicability;
  implementation_status: ImplementationStatus;
  maturity_level: number;
  justification: string | null;
  responsible_user_id: number | null;
  responsible_user_name: string | null;
  target_date: string | null;
  updated_at: string | null;
};

export type SoaSummary = {
  client_id: number;
  framework: string;
  total_controls: number;
  applicable_controls: number;
  implemented_controls: number;
  compliance_percentage: number;
  controls: ControlStatus[];
};

export type ControlUpdate = Partial<Pick<ControlStatus,
  "applicability" | "implementation_status" | "maturity_level" | "justification"
>>;

export async function getComplianceSoa(clientId: number): Promise<SoaSummary> {
  const summary = await request<SoaSummary>(`/compliance/soa?client_id=${clientId}`);
  if (summary.client_id !== clientId || summary.controls.length !== summary.total_controls) {
    throw new Error("No se pudo confirmar la declaración completa del cliente.");
  }
  return summary;
}

export function updateControlStatus(clientId: number, controlId: number, changes: ControlUpdate) {
  return request<ControlStatus>(`/compliance/controls/${controlId}?client_id=${clientId}`, {
    method: "PUT",
    body: JSON.stringify(changes),
  });
}

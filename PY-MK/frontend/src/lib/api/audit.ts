import { buildQuery, downloadFile, request } from "./client";

export type AuditItem = { id: number; action: string; entity_type: string; entity_id?: string | null; user_id?: number | null; created_at?: string | null; metadata_json?: string | null };

type AuditDateAuthorFilters = {
  date_from?: string;
  date_to?: string;
  user_id?: number;
};

export type AuditFilters = AuditDateAuthorFilters & {
  action?: string;
  entity_type?: string;
  entity_id?: string;
};

export async function getAuditLogs(limit?: number, filters?: AuditFilters & { offset?: number }): Promise<AuditItem[]> {
  return request<AuditItem[]>(`/audit-logs/${buildQuery({ limit, ...filters })}`);
}

export async function exportAuditLogs(format: "pdf" | "xlsx", filters: AuditFilters): Promise<void> {
  const query = buildQuery({ format, ...filters });
  await downloadFile(`/audit-logs/export${query}`, `auditoria.${format}`);
}

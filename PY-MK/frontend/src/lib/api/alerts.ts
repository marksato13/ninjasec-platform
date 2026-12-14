import { z } from "zod";
import { request } from "./client";

export type AlertItem = { type: string; severity: string; entity_type: string; entity_id: number; line_id?: number | null; message: string; created_at: string };
export type AlertRefreshResult = { integrations_marked_risk: number; devices_marked_pending_review: number };

const daysError = "Ingresa un número entero de 1 a 3650.";
const days = z.number({ error: daysError }).int(daysError).min(1, daysError).max(3650, daysError);
export const alertThresholdsSchema = z.object({ overdue_days: days, no_review_days: days });
export type AlertThresholds = z.infer<typeof alertThresholdsSchema>;

export async function getAlertThresholds(): Promise<AlertThresholds> {
  return alertThresholdsSchema.parse(await request<unknown>("/alerts/thresholds"));
}

export async function updateAlertThresholds(values: AlertThresholds): Promise<AlertThresholds> {
  const saved = await request<unknown>("/alerts/thresholds", {
    method: "PUT",
    body: JSON.stringify(alertThresholdsSchema.parse(values)),
  });
  return alertThresholdsSchema.parse(saved);
}

export async function getAlerts(clientId?: number): Promise<AlertItem[]> {
  const qs = clientId ? `?client_id=${clientId}` : "";
  return request<AlertItem[]>(`/alerts/active${qs}`);
}

export async function refreshAlerts(): Promise<AlertRefreshResult> {
  return request<AlertRefreshResult>("/alerts/refresh", { method: "POST" });
}

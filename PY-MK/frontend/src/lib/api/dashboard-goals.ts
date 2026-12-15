import { request } from "./client";
import type { Modo } from "@/lib/modo";

export type Metric = "direction" | "operations" | "sales" | "dev" | "sec" | "work" | "client" | "partner";
export type DashboardGoal = { metric: Metric; scope: Modo; target: number | null };

export function getGoals(signal: AbortSignal) {
  return request<DashboardGoal[]>("/dashboard-goals", { signal, cache: "no-store" });
}

export function updateGoal(data: DashboardGoal) {
  return request<DashboardGoal>("/dashboard-goals", {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

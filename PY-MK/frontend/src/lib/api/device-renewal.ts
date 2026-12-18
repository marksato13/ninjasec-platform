import { request } from "./client";

export type RenewalStatus = "expired" | "upcoming" | "current" | "unverified" | "ambiguous" | "unmatched";

export type RenewalDevice = {
  device_id: number;
  hostname: string;
  brand: string | null;
  model: string | null;
  catalog_id: number | null;
  link_source?: "linked" | "match" | null;
  eol_date: string | null;
  notice_url: string | null;
  status: RenewalStatus;
};

export type DeviceRenewalReport = {
  client_id: number;
  client_name: string;
  as_of: string;
  horizon: string;
  items: RenewalDevice[];
};

export async function getDeviceRenewal(clientId: number) {
  const report = await request<DeviceRenewalReport>(`/catalog/devices/renewal?client_id=${clientId}`);
  if (report.client_id !== clientId) throw new Error("El informe no corresponde al cliente seleccionado.");
  return report;
}

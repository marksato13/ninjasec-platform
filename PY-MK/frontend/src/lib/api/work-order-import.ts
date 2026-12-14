import { z } from "zod";

import { downloadFile, request } from "./client";

const base = "/work-orders/import";
const report = z.object({
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  rows: z.array(z.object({
    row: z.number().int().positive(), number: z.string(), quote: z.string(), tax_id: z.string(),
    currency: z.string(), amount: z.string().nullable(), reason: z.string(),
    status: z.enum(["ready", "duplicate", "conflict", "invalid", "imported"]),
  })).max(200),
  ready: z.number().int().nonnegative(),
  imported: z.number().int().nonnegative(),
});

export type OrderReport = z.infer<typeof report>;
export type ImportStep = { file: File; preview?: OrderReport };

export function workbookIssue(file: File) {
  if (!/\.xlsx$/i.test(file.name)) return "Elige un libro de Excel con extensión .xlsx.";
  if (!file.size) return "El archivo está vacío.";
  if (file.size > 2 * 1024 * 1024) return "El archivo supera los 2 MB.";
  return null;
}

export function downloadOrderTemplate() {
  return downloadFile(`${base}/template`, "plantilla-ordenes.xlsx");
}

export async function importOrders({ file, preview }: ImportStep) {
  const issue = workbookIssue(file);
  if (issue) throw new Error(issue);
  const body = new FormData();
  body.append("file", file);
  if (preview) {
    if (!preview.digest || !preview.ready || preview.imported) throw new Error("Revisa el archivo antes de confirmar.");
    body.append("digest", preview.digest);
  }
  const step = preview ? "confirm" : "preview";
  const result = report.parse(await request<unknown>(`${base}/${step}`, { method: "POST", body }));
  if (!preview && (result.imported || result.ready !== result.rows.filter(row => row.status === "ready").length)) {
    throw new Error("El resumen de filas no coincide con el detalle.");
  }
  return result;
}

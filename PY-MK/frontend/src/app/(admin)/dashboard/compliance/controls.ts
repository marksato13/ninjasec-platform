import { z } from "zod";
import type { Applicability, ControlStatus, ControlUpdate, ImplementationStatus } from "@/lib/api/compliance";

export const categories: Record<string, string> = {
  Organizational: "Organizacional",
  People: "Personas",
  Physical: "Físico",
  Technological: "Tecnológico",
};

export const statuses = {
  not_implemented: "Sin implementar",
  planned: "Planificado",
  partial: "Parcial",
  implemented: "Implementado",
} satisfies Record<ImplementationStatus, string>;

export const applicability = {
  applicable: "Aplica",
  not_applicable: "No aplica",
} satisfies Record<Applicability, string>;

export const emptyFilters = { search: "", category: "", state: "" };

const codeOrder = new Intl.Collator("es", { numeric: true });
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function filterControls(controls: ControlStatus[], filters: typeof emptyFilters) {
  const search = normalize(filters.search.trim());
  return controls.filter(control => {
    if (filters.category && control.category !== filters.category) return false;
    // Un control excluido puede conservar un estado de implementación previo.
    const state = control.applicability === "not_applicable" ? control.applicability : control.implementation_status;
    if (filters.state && filters.state !== state && filters.state !== control.applicability) return false;
    return normalize(`${control.code} ${control.title}`).includes(search);
  }).sort((a, b) => codeOrder.compare(a.code, b.code));
}

export const controlSchema = z.object({
  applicability: z.enum(["applicable", "not_applicable"]),
  implementation_status: z.enum(["not_implemented", "planned", "partial", "implemented"]),
  maturity_level: z.number().int().min(0).max(5),
  justification: z.string().trim(),
}).refine(draft => draft.applicability === "applicable" || draft.justification.length > 0, {
  path: ["justification"],
  message: "Explica por qué este control no aplica al cliente.",
});

export type ControlDraft = z.infer<typeof controlSchema>;

export function controlChanges(control: ControlStatus, draft: ControlDraft): ControlUpdate {
  // El PUT conserva los campos omitidos, incluidos responsable y fecha objetivo.
  const changes: ControlUpdate = {};
  if (draft.applicability !== control.applicability) changes.applicability = draft.applicability;
  if (draft.applicability === "applicable") {
    if (draft.implementation_status !== control.implementation_status) changes.implementation_status = draft.implementation_status;
    if (draft.maturity_level !== control.maturity_level) changes.maturity_level = draft.maturity_level;
  }
  if (draft.justification !== (control.justification ?? "").trim()) changes.justification = draft.justification || null;
  return changes;
}

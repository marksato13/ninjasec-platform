import type { TaskEvidence, TaskEvidenceInput } from "./api/projects";

export function positiveId(raw: string | null): number | null {
  if (!raw || !/^[1-9][0-9]*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export function evidenceKey(item?: TaskEvidence | null) {
  return item ? `${item.kind}:${item.id}` : "";
}

export function evidenceLabel(item: TaskEvidence) {
  return `${item.kind === "ticket" ? "Ticket" : "Hallazgo"} #${item.id} · ${item.title}`;
}

export function evidenceUrl(item: TaskEvidence) {
  if (!positiveId(String(item.id))) return null;
  if (item.kind === "ticket") return `/dashboard/support-tickets?ticket=${item.id}`;
  return item.kind === "finding" && positiveId(String(item.review_id))
    ? `/dashboard/security-reviews/${item.review_id}?hallazgo=${item.id}` : null;
}

// Omitir ambos campos preserva incluso un vínculo que la API no deja consultar.
export function evidencePatch(original: TaskEvidence | null | undefined, next: TaskEvidence | null): TaskEvidenceInput {
  if (evidenceKey(original) === evidenceKey(next)) return {};
  return {
    ticket_id: next?.kind === "ticket" ? next.id : null,
    finding_id: next?.kind === "finding" ? next.id : null,
  };
}

import type { LeadItem } from "@/lib/api";
import { utcMillis } from "@/lib/dashboard-filters";

type Stage = { key: string; label: string; color: string; moves: string[] };

export const STAGES: Stage[] = [
  { key: "NEW", label: "Nuevos", color: "var(--primary)", moves: ["CONTACTED"] },
  { key: "CONTACTED", label: "Contactados", color: "var(--violeta)", moves: ["NEW", "QUALIFIED"] },
  { key: "QUALIFIED", label: "Calificados", color: "var(--warning)", moves: ["CONTACTED", "PROPOSAL"] },
  { key: "PROPOSAL", label: "Propuesta", color: "var(--info)", moves: ["QUALIFIED", "CLOSED_WON", "CLOSED_LOST"] },
  { key: "CLOSED_WON", label: "Ganados", color: "var(--success)", moves: [] },
  { key: "CLOSED_LOST", label: "Perdidos", color: "var(--danger)", moves: [] },
  { key: "CLOSED", label: "Cierre histórico", color: "var(--muted)", moves: [] },
];

export function stageOf(lead: LeadItem) {
  return STAGES.find(stage => stage.key === lead.status);
}

export function canConvert(lead: LeadItem) {
  return lead.status === "CLOSED_WON" && lead.converted_client_id == null;
}

const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

export function pipeline(leads: LeadItem[], search: string, minDays: number, now: number) {
  const query = normalize(search.trim());
  const rows = leads.flatMap(lead => {
    if (query && !normalize([lead.company_name, lead.contact_name, lead.email, lead.phone,
      lead.interest_area, lead.source].join(" ")).includes(query)) return [];
    const created = lead.created_at ? utcMillis(lead.created_at) : NaN;
    const days = Number.isFinite(created) ? Math.max(0, Math.floor((now - created) / 86_400_000)) : null;
    if (minDays && (days === null || days < minDays)) return [];
    return [{ lead, days, created: days === null ? Infinity : created }];
  }).sort((a, b) => a.created - b.created || a.lead.id - b.lead.id);

  const groups = Map.groupBy(rows, ({ lead }) => lead.status);
  const stages = STAGES.filter(s => s.key !== "CLOSED" || leads.some(l => l.status === s.key));
  const won = groups.get("CLOSED_WON") ?? [];
  const pending = won.filter(({ lead }) => canConvert(lead)).length;
  const open = stages.reduce((sum, s) => sum + (s.moves.length ? groups.get(s.key)?.length ?? 0 : 0), 0);
  return { groups, stages, pending, open, won: won.length, total: rows.length };
}

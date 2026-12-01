import type { IntegrationItem } from "@/lib/api";

type Estado = { label: string; badge: string; color: string };

// Valores que escribe el servidor: pending al crear, connected/error al recoger
// datos y risk con la licencia vencida. active solo viene de datos antiguos.
const ESTADOS: Record<string, Estado> = {
  active: { label: "Activa", badge: "badge-active", color: "var(--success)" },
  connected: { label: "Conectada", badge: "badge-active", color: "var(--success)" },
  pending: { label: "Pendiente", badge: "badge-pending", color: "var(--warning)" },
  error: { label: "Con error", badge: "badge-rejected", color: "var(--danger)" },
  risk: { label: "En riesgo", badge: "badge-rejected", color: "var(--danger)" },
};

export function estadoConsola(item: Pick<IntegrationItem, "status" | "effective_status" | "is_license_expired">): Estado {
  if (item.is_license_expired) return { label: "Licencia vencida", badge: "badge-rejected", color: "var(--danger)" };
  const valor = item.effective_status || item.status;
  return ESTADOS[valor] ?? { label: valor || "Sin estado", badge: "badge-draft", color: "var(--muted)" };
}

export function consolaConectada(item: IntegrationItem): boolean {
  return !item.is_license_expired && ["active", "connected"].includes(item.effective_status || item.status);
}

/** Una fecha sin hora es un día del calendario: leerla como UTC la corre un día en Perú. */
function aFecha(iso: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
}

export function fechaCorta(iso?: string | null): string {
  if (!iso) return "—";
  const d = aFecha(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-PE");
}

/** Días de calendario hasta la fecha; negativo si ya pasó. */
export function diasHasta(iso: string): number {
  const dia = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((dia(aFecha(iso)) - dia(new Date())) / 86400000);
}

const dias = (n: number) => `${n} día${n === 1 ? "" : "s"}`;

export function textoLicencia(iso?: string | null): { label: string; color: string } {
  if (!iso) return { label: "Sin fecha de vencimiento", color: "var(--muted)" };
  const n = diasHasta(iso);
  if (n < 0) return { label: `Venció hace ${dias(-n)}`, color: "var(--danger)" };
  if (n === 0) return { label: "Vence hoy", color: "var(--warning)" };
  return { label: `Vence en ${dias(n)}`, color: n <= 30 ? "var(--warning)" : "var(--success)" };
}

export function textoHace(n: number): string {
  return n <= 0 ? "hoy" : n === 1 ? "ayer" : `hace ${dias(n)}`;
}

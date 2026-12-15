import type { DashboardClient, LineaNegocio, ProjectItem, SupportTicketItem } from "@/lib/api";
import { type MapaAreas, proyectoEnModo } from "@/lib/lineas";
import { type Modo, visibleEnModo } from "@/lib/modo";

// Un indicador y el listado al que lleva deben usar el mismo criterio.
export const DASHBOARD_LINKS = {
  leads: "/dashboard/leads?status=open",
  requests: "/dashboard/services?status=all",
  clients: "/dashboard/clients?status=active",
  projects: "/dashboard/projects?status=ongoing",
  tickets: "/dashboard/support-tickets?status=unresolved",
} as const;

export const isActiveClient = (client: Pick<DashboardClient, "commercial_status">) =>
  client.commercial_status === "active";

export const isOpenProject = (project: Pick<ProjectItem, "status">) =>
  project.status === "planning" || project.status === "active" || project.status === "paused";

export const isOpenTicket = (ticket: Pick<SupportTicketItem, "status">) =>
  ticket.status === "open" || ticket.status === "in_progress" || ticket.status === "pending";

type MatchesId = (id: number | null | undefined) => boolean;

export function lineInMode(lines: readonly LineaNegocio[] | undefined, mode: Modo): MatchesId {
  if (mode === "todo") return () => true;
  const families = new Map(lines?.map(line => [line.id, line.family]));
  return id => !id || visibleEnModo(families.get(id), mode);
}

/** Basta un proyecto o servicio de la familia. Sin vínculos conocidos se muestra en ambas. */
export function clientInMode(
  clients: readonly DashboardClient[] | undefined,
  projects: readonly ProjectItem[] | undefined,
  areas: MapaAreas,
  mode: Modo,
): MatchesId {
  if (mode === "todo") return () => true;
  const matches = new Map<number, boolean>();
  for (const client of clients ?? []) {
    const families = client.service_families;
    if (families?.length) matches.set(client.id, families.some(family => visibleEnModo(family, mode)));
  }
  for (const project of projects ?? []) {
    const id = project.client_id;
    if (id && !matches.get(id)) matches.set(id, proyectoEnModo(project, areas, mode));
  }
  return id => !id || matches.get(id) !== false;
}

export function ticketInMode(
  ticket: Pick<SupportTicketItem, "line_id" | "client_id">,
  matchesLine: MatchesId,
  matchesClient: MatchesId,
): boolean {
  return ticket.line_id ? matchesLine(ticket.line_id) : matchesClient(ticket.client_id);
}

/** La vista conjunta puede abrir una sola línea sin alterar el modo de la cabecera. */
export function listMode(mode: Modo, line: string | null): Modo {
  return mode === "todo" && (line === "sec" || line === "dev") ? line : mode;
}

export function listUrl(path: string, search: string, key: "line" | "status" | "ticket", value: string) {
  const params = new URLSearchParams(search);
  if (value) params.set(key, value);
  else params.delete(key);
  return params.size ? `${path}?${params}` : path;
}

// La API interpreta sus timestamps sin zona en UTC. Lima está a UTC−5.
// El extremo superior es inclusivo y PostgreSQL conserva microsegundos.
export function reportRange(from: string, to: string) {
  if (from && to && from > to) return null;
  const start = (day: string) => Date.parse(day + "T05:00:00Z");
  const utc = (time: number) => new Date(time).toISOString().slice(0, 19);
  if ((from && !Number.isFinite(start(from))) || (to && !Number.isFinite(start(to)))) return null;
  return {
    date_from: from ? utc(start(from)) + ".000000" : undefined,
    date_to: to ? utc(start(to) + 86_400_000 - 1) + ".999999" : undefined,
  };
}

export function utcMillis(value: string) {
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : value + "Z");
}

export function inReportRange(
  value: string | null | undefined,
  range: ReturnType<typeof reportRange>,
) {
  if (!range) return false;
  if (!range.date_from && !range.date_to) return true;
  if (!value) return false;
  const stamp = utcMillis(value);
  return (!range.date_from || stamp >= utcMillis(range.date_from))
    && (!range.date_to || stamp <= utcMillis(range.date_to));
}

export function ticketStats(tickets: readonly SupportTicketItem[]) {
  let open = 0;
  let closed = 0;
  let critical = 0;
  let high = 0;
  let resolved = 0;
  let duration = 0;
  for (const ticket of tickets) {
    if (isOpenTicket(ticket)) {
      open++;
      if (ticket.priority === "critical") critical++;
      if (ticket.priority === "high") high++;
    } else if (ticket.status === "resolved" || ticket.status === "closed") {
      closed++;
      if (ticket.closed_at && ticket.opened_at) {
        const elapsed = utcMillis(ticket.closed_at) - utcMillis(ticket.opened_at);
        if (elapsed >= 0) {
          duration += elapsed;
          resolved++;
        }
      }
    }
  }
  return {
    total: tickets.length,
    open_count: open,
    closed_count: closed,
    by_priority: { critical, high },
    avg_resolution_hours: resolved ? Math.round(duration / resolved / 36_000) / 100 : null,
  };
}

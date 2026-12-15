import type {
  AlertItem, LeadItem, MisMenus, NivelAcceso, ProjectItem, RiskItem, SecurityReviewItem, SupportTicketItem,
} from "@/lib/api";
import { rutaDisponible } from "@/lib/capsulas";
import { TRAINING_PATH } from "@/lib/hooks/use-pending-approvals";
import { isOpenProject } from "@/lib/dashboard-filters";
import type { Modo } from "@/lib/modo";

export type View = "direction" | "sales" | "operations" | "dev" | "sec";
export const VIEW_NAMES: Record<View, string> = {
  direction: "Dirección", sales: "Comercial", operations: "Operaciones", dev: "Ninja Dev", sec: "Ninja Sec",
};

const salesModules = [
  { href: "/dashboard/leads", label: "Posibles clientes" },
  { href: "/dashboard/soluciones", label: "Soluciones" },
  { href: "/dashboard/ideas", label: "Ideas de proyecto" },
  { href: "/dashboard/services", label: "Servicios" },
  { href: "/dashboard/clients", label: "Clientes" },
  { href: "/dashboard/work-requests", label: "Solicitudes y cotizaciones" },
];

export function trainingDestination(role: string, menus: MisMenus, levelFor: (path: string) => NivelAcceso | undefined) {
  if (menus.role !== role || !["admin", "super_admin", "collaborator"].includes(role) ||
      !menus.staff?.includes(TRAINING_PATH) || !rutaDisponible(TRAINING_PATH) ||
      menus.blocked.some(path => TRAINING_PATH === path || TRAINING_PATH.startsWith(path + "/"))) return null;
  const level = levelFor(TRAINING_PATH);
  if (role !== "super_admin" && level !== "read" && level !== "write") return null;
  return role === "collaborator" ? TRAINING_PATH : `${TRAINING_PATH}?tab=equipo`;
}

export function managementAccess(
  role: string, menus: MisMenus, levelFor: (path: string) => NivelAcceso | undefined, mode: Modo,
) {
  const visible = (path: string) => menus.staff?.includes(path) === true &&
    !menus.blocked.some((item) => path === item || path.startsWith(`${item}/`));
  const allowed = (path: string) => {
    const level = levelFor(path);
    return visible(path) && (level === "read" || level === "write");
  };
  const supervisor = role === "super_admin";
  const sec = mode !== "dev" && menus.families.includes("sec");
  const dev = mode !== "sec" && menus.families.includes("dev");
  const salesLinks = salesModules.filter(({ href }) => allowed(href));
  const access = {
    salesLinks,
    training: trainingDestination(role, menus, levelFor),
    services: salesLinks.some(link => link.href === "/dashboard/services"),
    leads: salesLinks.some(link => link.href === "/dashboard/leads"),
    clients: salesLinks.some(link => link.href === "/dashboard/clients"),
    quotes: allowed("/dashboard/work-requests"),
    orders: allowed("/dashboard/work-orders"),
    projects: allowed("/dashboard/projects"),
    tickets: allowed("/dashboard/support-tickets"),
    windows: allowed("/dashboard/work-windows"),
    deployments: dev && allowed("/dashboard/despliegues"),
    risks: sec && allowed("/dashboard/risks"),
    reviews: sec && allowed("/dashboard/security-reviews"),
    inventory: sec && allowed("/dashboard/vulnerabilities"),
    integrations: sec && allowed("/dashboard/integrations"),
    audit: supervisor && visible("/dashboard/audit"),
    settings: supervisor && visible("/dashboard/settings"),
    collaborators: allowed("/dashboard/collaborators"),
  };
  const views: View[] = [];
  if (menus.role === role && (role === "admin" || supervisor) && visible("/dashboard")) {
    const operations = access.projects || access.tickets || access.orders;
    const sales = salesLinks.length > 0;
    const security = sec && (operations || access.reviews || access.risks || access.inventory);
    const development = dev && (operations || access.deployments);
    if (supervisor && (sales || operations || security || development || access.audit)) views.push("direction");
    if (sales) views.push("sales");
    if (operations) views.push("operations");
    if (development) views.push("dev");
    if (security) views.push("sec");
    // Con solo Formación, Operaciones muestra la bandeja sin habilitar otras fuentes.
    if (!views.length && access.training) views.push("operations");
  }
  // La preferencia Todo sigue mostrando asignaciones. Una única familia dispone
  // además de su espacio técnico, aunque no tenga selector de modo.
  const family = menus.families.length === 1 ? menus.families[0] : null;
  const preferred = views.includes("direction") ? "direction"
    : family && views.includes(family) ? family : views.includes("operations") ? "operations" : views[0];
  return { ...access, views, preferred };
}

export type Access = ReturnType<typeof managementAccess>;

// Solo se crean enlaces a destinos conocidos. Un aviso con entidad o identificador
// incoherente no se muestra como telemetría, ni siquiera desde la caché.
export function workNotice(alert: AlertItem, training: string | null) {
  const id = alert.entity_id;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  // Las decisiones del declarante siempre abren su ficha, incluso si también gestiona el equipo.
  if (training && alert.line_id === null && alert.severity === "info") {
    if (alert.type === "skill_reviewed" && alert.entity_type === "user_skill") {
      return { kind: "review", label: "Mis skills", href: `${TRAINING_PATH}?tab=skills` } as const;
    }
    if (alert.type === "certification_reviewed" && alert.entity_type === "user_certification") {
      return { kind: "review", label: "Mis certificaciones", href: TRAINING_PATH } as const;
    }
  }
  if (training && alert.type === "certification_expiring" && alert.entity_type === "user_certification"
      && alert.line_id === null && alert.severity === "warning") {
    return { kind: "certification", label: "Certificación por vencer", href: training } as const;
  }
  if (alert.type === "quote_expiring" && alert.entity_type === "quote") {
    return { kind: "quote", label: "Cotización por vencer", href: `/dashboard/quotes/${id}` } as const;
  }
  if (alert.type === "order_unassigned" && alert.entity_type === "work_order") {
    return { kind: "order", label: "Orden sin responsable", href: `/dashboard/work-orders/${id}` } as const;
  }
  return null;
}

export function visibleNotice(alert: AlertItem, allow: {
  quotes: boolean; orders: boolean; telemetry: boolean; training: string | null; personal?: boolean;
}, inScope: (line?: number | null) => boolean) {
  const notice = workNotice(alert, allow.training);
  if (alert.type === "skill_reviewed" || alert.type === "certification_reviewed" || alert.entity_type === "user_skill") {
    return allow.personal === true && notice?.kind === "review";
  }
  if (alert.type === "certification_expiring" || alert.entity_type === "user_certification") return notice?.kind === "certification";
  if (notice) return (notice.kind === "quote" ? allow.quotes : allow.orders) && inScope(alert.line_id);
  return allow.telemetry && alert.entity_type !== "quote" && alert.entity_type !== "work_order" &&
    alert.type !== "quote_expiring" && alert.type !== "order_unassigned";
}

// null = fuente fuera de la vista. Un error nunca conserva datos anteriores.
export type Source<T> = { data?: T; error: boolean } | null;
export function derive<T, U>(source: Source<T>, select: (data: T) => U, ...dependencies: Source<unknown>[]): Source<U> {
  if (!source) return null;
  if (source.error || dependencies.some((d) => d?.error)) return { error: true };
  if (!source.data || dependencies.some((d) => d && d.data === undefined)) return { error: false };
  return { data: select(source.data), error: false };
}

const CLOSED_LEADS = new Set(["CLOSED_WON", "CLOSED_LOST", "CLOSED"]);
export const isNew = (record: { status: string }) => record.status === "NEW";
export const isOpenLead = (lead: LeadItem) => !CLOSED_LEADS.has(lead.status);
export const isUrgent = (ticket: SupportTicketItem) => ["critical", "high"].includes(ticket.priority);
export const isOpenReview = (review: SecurityReviewItem) => ["scheduled", "in_progress"].includes(review.status);
export const score = (risk: RiskItem) => risk.residual_score ?? risk.inherent_score;
export const isHighRisk = (risk: RiskItem) => risk.status !== "closed" && score(risk) >= 12;

const DAY = 86_400_000;
const limaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Lima" });
// Las fechas de entrega son días del calendario, sin hora ni zona.
export function dayNumber(date: string) {
  return Date.parse(`${date}T00:00:00Z`) / DAY;
}
export function todayInLima(now: Date) {
  return dayNumber(limaDate.format(now));
}
export function monday(day: number) {
  return day - ((new Date(day * DAY).getUTCDay() + 6) % 7);
}
export function shortDate(day: number) {
  return new Date(day * DAY).toLocaleDateString("es-PE", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function deliveryDates(projects: ProjectItem[], today: number) {
  const upcoming = [];
  for (const project of projects) {
    if (!isOpenProject(project) || !project.end_date) continue;
    const day = dayNumber(project.end_date);
    if (Number.isFinite(day) && day <= today + 30) upcoming.push({ project, day });
  }
  upcoming.sort((a, b) => a.day - b.day);
  return {
    overdue: upcoming.filter(({ day }) => day < today),
    week: upcoming.filter(({ day }) => day >= today && day < monday(today) + 7),
    later: upcoming.filter(({ day }) => day >= monday(today) + 7),
  };
}

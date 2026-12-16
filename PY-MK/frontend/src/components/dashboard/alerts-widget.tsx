"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Award, Bell, CalendarClock, CheckCircle, ClipboardList, ChevronRight, MessageSquareText } from "lucide-react";
import Link from "next/link";

import { AlertItem, getAlerts, getMisLineas } from "@/lib/api";
import { lineInMode } from "@/lib/dashboard-filters";
import { useModo } from "@/lib/modo";
import { visibleNotice, workNotice } from "./inicio/gestion";
import { useWorkAccess } from "./inicio/use-work-access";
import { useAlertsSocket } from "@/lib/hooks/use-alerts-socket";
import { QK } from "@/lib/query-keys";
import { ListRow } from "./dashboard-widgets";

const SEVERITY_LABEL: Record<string, string> = {
  critical: "Crítica", high: "Alta", warning: "Atención", medium: "Media", low: "Baja", info: "Info",
};

export function severityColor(severity: string): string {
  switch (severity) {
    case "critical": return "var(--danger)";
    case "high":     return "#F59E0B";
    case "warning":
    case "medium":   return "var(--warning)";
    default:         return "var(--success)";
  }
}

export function formatRelativeDate(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  const diff = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diff < 1)    return "ahora mismo";
  if (diff < 60)   return `hace ${diff} min`;
  if (diff < 1440) return `hace ${Math.floor(diff / 60)} h`;
  return `hace ${Math.floor(diff / 1440)} días`;
}

function AlertRow({ alert, training, onNavigate }: { alert: AlertItem; training: string | null; onNavigate?: () => void }) {
  const target = workNotice(alert, training);
  if (target) {
    const Icon = { review: MessageSquareText, certification: Award, quote: CalendarClock, order: ClipboardList }[target.kind];
    return (
      <Link href={target.href} className="list-row min-w-0" onClick={onNavigate}>
        <Icon size={19} className="shrink-0" color={target.kind === "review" ? "var(--info)" : "var(--warning)"} aria-hidden="true" />
        <span className="grid min-w-0 flex-1 gap-1 [overflow-wrap:anywhere]">
          <span className="muted-small">{target.label}</span>
          <strong className="text-sm">{alert.message}</strong>
        </span>
        <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
      </Link>
    );
  }
  return (
    <ListRow icon={<AlertTriangle size={16} />} iconColor={severityColor(alert.severity)}
      title={alert.message} subtitle={alert.type?.startsWith("device_eol_") ? "Fin de vida del modelo" :
        alert.type === "warranty_expired" ? "Garantía de dispositivo" : alert.entity_type}
      meta={formatRelativeDate(alert.created_at)}
      badge={{ label: SEVERITY_LABEL[alert.severity] ?? alert.severity, color: severityColor(alert.severity) }}
    />
  );
}

type AlertsWidgetProps = {
  alerts: AlertItem[];
};

/** Panel completo de alertas activas — usado en el dashboard general. */
export function AlertsWidget({ alerts: items }: AlertsWidgetProps) {
  const { access, error } = useWorkAccess();
  if (error) return <p role="alert">No se pudieron consultar las notificaciones.</p>;
  if (!access) return <p role="status">Cargando notificaciones…</p>;
  const { training } = access;
  const alerts = items.filter(item => visibleNotice(item, {
    training, quotes: access.canRead("quotes"), orders: access.canRead("work-orders"), telemetry: true,
  }, () => true));
  return (
    <article className="panel">
      <div className="panel-head">
        <div><p className="eyebrow">Alertas activas</p><h3>Avisos del equipo</h3></div>
        <span className="muted-small">{alerts.length} alerta{alerts.length !== 1 ? "s" : ""}</span>
      </div>
      {alerts.length === 0 ? (
        <div className="empty-state" style={{ color: "var(--success)" }}><CheckCircle size={16} aria-hidden="true" /> Sin alertas activas — todo en orden</div>
      ) : (
        <div className="stack-gap-sm">
          {alerts.map((alert) => (
            <AlertRow key={`${alert.type}-${alert.entity_id}`} alert={alert} training={training} />
          ))}
        </div>
      )}
    </article>
  );
}

const BELL_PREVIEW_LIMIT = 6;

const CRITICAL_KINDS = [
  { type: "license_expired", entity: "integration", module: "integrations", one: "licencia vencida", many: "licencias vencidas" },
  { type: "critical_finding_open", entity: "review_finding", module: "reviews", one: "hallazgo crítico abierto", many: "hallazgos críticos abiertos" },
  { type: "critical_device_offline", entity: "device", module: "devices", one: "dispositivo crítico sin conexión", many: "dispositivos críticos sin conexión" },
] as const;

function criticalKind(alert: AlertItem) {
  return alert.severity === "critical" ? CRITICAL_KINDS.find(kind => kind.type === alert.type) : undefined;
}

// El borrador se construye solo con cantidades y textos fijos. Los mensajes pueden contener datos del cliente.
function criticalDraft(alerts: AlertItem[]) {
  const rows = [];
  let total = 0;
  for (const kind of CRITICAL_KINDS) {
    const count = alerts.filter(item => criticalKind(item) === kind).length;
    if (!count) continue;
    total += count;
    rows.push(`• ${count} ${count === 1 ? kind.one : kind.many}`);
  }
  if (!total) return null;
  return {
    subject: `Ninja Tech · ${total} ${total === 1 ? "alerta crítica activa" : "alertas críticas activas"}`,
    body: `Alertas críticas de la vista actual\n\n${rows.join("\n")}\n\nRevisa la campana de Ninja Tech para ver los detalles.`,
  };
}

function DraftPart({ label, text }: { label: "Asunto" | "Cuerpo"; text: string }) {
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  async function copy() {
    setStatus("copying");
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-sm">{label}</strong>
        <button type="button" className="button button-secondary button-sm" onClick={copy} disabled={status === "copying"}>
          Copiar {label.toLowerCase()}
        </button>
      </div>
      <div className="select-text whitespace-pre-line text-sm leading-5">{text}</div>
      {status === "copied" && <span role="status" className="muted-small">{label} copiado</span>}
      {status === "failed" && <span role="alert" className="form-error">Selecciona el texto y cópialo manualmente.</span>}
    </div>
  );
}

/** Campana de notificaciones — visible en el topbar de todas las páginas del dashboard. */
export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { error, access } = useWorkAccess();
  const mode = useModo();
  const queryClient = useQueryClient();
  const rootRef = useRef<HTMLDivElement>(null);

  const socketStatus = useAlertsSocket();
  const feed = useQuery<AlertItem[]>({
    queryKey: QK.alerts(undefined),
    queryFn: () => getAlerts(undefined),
    enabled: socketStatus === "fallback",
    refetchInterval: socketStatus === "fallback" ? 60_000 : false,
  });

  const allow = {
    personal: true,
    training: access?.training ?? null,
    quotes: !!access?.canRead("quotes"),
    orders: !!access?.canRead("work-orders"),
    telemetry: true,
  };
  const readable = feed.isSuccess && access ? feed.data.filter((item) => {
    const kind = criticalKind(item);
    return !kind || (kind.entity === item.entity_type && access.canRead(kind.module) &&
      Number.isSafeInteger(item.entity_id) && item.entity_id > 0 &&
      (item.line_id == null || (Number.isSafeInteger(item.line_id) && item.line_id > 0)));
  }) : [];
  const scoped = mode !== "todo" && readable.some((alert) => !!alert.line_id &&
    (criticalKind(alert) || visibleNotice(alert, { ...allow, telemetry: false }, () => true)));
  const lines = useQuery({ queryKey: QK.misLineas(), queryFn: getMisLineas, enabled: scoped, staleTime: 60_000 });
  const failed = feed.isError || error || (scoped && lines.isError);
  const loading = !feed.isSuccess || !access || (scoped && !lines.isSuccess);
  const inScope = lineInMode(lines.data, mode);
  const seen = new Set<string>();
  const alerts = failed || loading ? [] : readable.filter((item) => {
    if (!visibleNotice(item, allow, inScope)) return false;
    if (!criticalKind(item)) return true;
    if (item.line_id && mode !== "todo" && !lines.data?.some(line => line.id === item.line_id && line.family === mode)) return false;
    const key = `${item.type}-${item.entity_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const criticalCount = alerts.filter((a) => a.severity === "critical").length;
  const totalCount = alerts.length;
  const current = socketStatus === "push" || (socketStatus === "fallback" && feed.isFetchedAfterMount && !feed.isPaused);
  const draft = open && current && criticalCount && !(scoped && lines.isPaused) ? criticalDraft(alerts) : null;

  function openNotice(alert: AlertItem) {
    setOpen(false);
    // También actualiza el estado si ya está abierta la misma pestaña de Formación.
    if (access && (alert.type === "skill_reviewed" || alert.type === "certification_reviewed")) {
      const [resource] = alert.type === "skill_reviewed" ? QK.userSkills() : QK.certifications();
      const userId = access.viewer.id;
      void queryClient.invalidateQueries({
        // Solo la consulta raíz y la ficha personal. La matriz y los proyectos comparten el prefijo.
        predicate: ({ queryKey }) => queryKey[0] === resource && (queryKey.length === 1 ||
          (queryKey.length === 3 && queryKey[1] === "mine" && queryKey[2] === userId)),
      });
    }
  }

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div
      className="notification-center"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          rootRef.current?.querySelector("button")?.focus();
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        className={`notification-bell ${criticalCount > 0 ? "notification-bell--critical" : ""}`}
        onClick={() => { setExpanded(false); setOpen((v) => !v); }}
        aria-label={`Notificaciones${totalCount > 0 ? `, ${totalCount} activas` : ""}`}
        aria-expanded={open}
      >
        <Bell size={20} aria-hidden="true" />
        {totalCount > 0 && (
          <span className={`notification-bell__count ${criticalCount > 0 ? "notification-bell__count--critical" : ""}`}>
            {totalCount > 9 ? "9+" : totalCount}
          </span>
        )}
      </button>

      {open && (
        <div className="notification-panel">
          <div className="notification-panel__head">
            <strong>Notificaciones</strong>
            {!failed && !loading && <span className="muted-small">{totalCount} activa{totalCount !== 1 ? "s" : ""}</span>}
          </div>
          <div className="notification-panel__body grid-cols-1">
            {draft && (
              <details className="min-w-0 px-2">
                <summary className="cursor-pointer py-2 text-sm font-semibold text-[var(--primary)]">Preparar correo de alertas críticas</summary>
                <div className="grid min-w-0 gap-4 pb-3" key={draft.body}>
                  <span className="muted-small">Borrador con cantidades. El envío es manual.</span>
                  <DraftPart label="Asunto" text={draft.subject} />
                  <DraftPart label="Cuerpo" text={draft.body} />
                </div>
              </details>
            )}
            {failed ? (
              <p className="form-error" role="alert">No se pudieron consultar las notificaciones.</p>
            ) : loading ? <p role="status">Cargando notificaciones…</p> : !totalCount ? (
              <div className="empty-state"><CheckCircle size={16} aria-hidden="true" /> Sin alertas activas</div>
            ) : (expanded ? alerts : alerts.slice(0, BELL_PREVIEW_LIMIT)).map((alert) => (
              <AlertRow key={`${alert.type}-${alert.entity_id}`} alert={alert} training={allow.training}
                onNavigate={() => openNotice(alert)} />
            ))}
          </div>
          {totalCount > BELL_PREVIEW_LIMIT && (
            <button type="button" className="notification-panel__footer w-full" aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}>
              {expanded ? "Ver menos" : `Ver las ${totalCount} notificaciones`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

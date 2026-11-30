"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AuditItem, DashboardUser, exportAuditLogs, getAuditLogs, getUsers } from "@/lib/api";
import { GraficoBarras } from "@/components/ui/grafico-barras";
import { QK } from "@/lib/query-keys";
import { notifyError } from "@/lib/alerts";
import { getAuditActionLabel, getAuditEntityLabel } from "@/lib/audit-labels";

const ACTION_BADGE: Record<string, string> = {
  "client.created":       "badge-active",
  "client.updated":       "badge-pending",
  "client.deleted":       "badge-rejected",
  "client.access_granted": "badge-active",
  "client.access_revoked": "badge-rejected",
  "user.created":         "badge-active",
  "user.updated":         "badge-pending",
  "user.deleted":         "badge-rejected",
  "integration.created":  "badge-active",
  "integration.updated":  "badge-pending",
  "device.created":       "badge-active",
  "device.updated":       "badge-pending",
  "device.retired":       "badge-archived",
  "review.created":       "badge-active",
  "review.updated":       "badge-pending",
  "review.closed":        "badge-approved",
  "ticket.created":       "badge-active",
  "ticket.updated":       "badge-pending",
  "ticket.resolved":      "badge-approved",
};

function actionColor(action: string): string {
  if (action.includes("delete") || action.includes("retired")) return "var(--danger)";
  if (action.includes("create")) return "var(--success)";
  if (action.includes("update") || action.includes("closed") || action.includes("resolved")) return "var(--warning)";
  return "var(--primary)";
}

function formatTs(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
}

export default function DashboardAuditPage() {
  return (
    <Suspense fallback={<div className="state-panel">Cargando auditoría...</div>}>
      <AuditPageWithSearchParams />
    </Suspense>
  );
}

function AuditPageWithSearchParams() {
  const searchParams = useSearchParams();
  return <AuditPageInner key={searchParams.toString()} />;
}

/** Lo que cabe en una página del servidor. */
const MAX_EVENTOS = 1000;

function AuditPageInner() {
  const searchParams = useSearchParams();
  const [filterAction, setFilterAction] = useState("");
  const [filterEntity, setFilterEntity] = useState(() => searchParams.get("entity_type") ?? "");
  const [filterEntityId, setFilterEntityId] = useState(() => searchParams.get("entity_id") ?? "");
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);

  const { data: items = [], error: itemsError, isLoading } = useQuery<AuditItem[]>({
    queryKey: QK.auditLogs(),
    queryFn: () => getAuditLogs(MAX_EVENTOS),
  });

  const { data: users = [] } = useQuery<DashboardUser[]>({
    queryKey: QK.users(),
    queryFn: () => getUsers(),
  });

  const error = itemsError;

  function userName(userId?: number | null) {
    if (!userId) return "Sistema";
    return users.find((u) => u.id === userId)?.full_name || `Usuario #${userId}`;
  }

  const actionTypes = useMemo(() => [...new Set(items.map((i) => i.action))].sort(), [items]);
  const entityTypes = useMemo(() => [...new Set(items.map((i) => i.entity_type).filter(Boolean))].sort(), [items]);

  const filtered = useMemo(() => items
    .filter((i) => !filterAction || i.action === filterAction)
    .filter((i) => !filterEntity || i.entity_type === filterEntity)
    .filter((i) => !filterEntityId || String(i.entity_id ?? "") === filterEntityId)
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")),
  [items, filterAction, filterEntity, filterEntityId]);

  const frecuentes = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const i of filtered) conteo.set(i.action, (conteo.get(i.action) ?? 0) + 1);
    return [...conteo].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([accion, valor]) => ({ nombre: getAuditActionLabel(accion), valor }));
  }, [filtered]);

  async function handleExport(format: "pdf" | "xlsx") {
    setExporting(format);
    try {
      await exportAuditLogs(format, {
        action: filterAction || undefined,
        entity_type: filterEntity || undefined,
        entity_id: filterEntityId || undefined,
      });
    } catch (err) {
      notifyError("No se pudo exportar", err instanceof Error ? err.message : undefined);
    } finally {
      setExporting(null);
    }
  }

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div><p className="eyebrow">Admin</p><h2>Auditoría</h2></div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <span style={{ color: "var(--muted)", fontSize: "0.9rem" }}>{filtered.length} evento{filtered.length !== 1 ? "s" : ""}</span>
          <button className="button button-ghost" type="button" disabled={exporting !== null} onClick={() => handleExport("pdf")}>{exporting === "pdf" ? "Generando..." : "Exportar PDF"}</button>
          <button className="button button-ghost" type="button" disabled={exporting !== null} onClick={() => handleExport("xlsx")}>{exporting === "xlsx" ? "Generando..." : "Exportar XLSX"}</button>
        </div>
      </div>

      {error && <p className="form-error">{error instanceof Error ? error.message : "No se pudo cargar auditoría"}</p>}

      {items.length >= MAX_EVENTOS ? (
        <p className="muted-small" style={{ margin: 0 }}>Se muestran los {MAX_EVENTOS} eventos más recientes. Filtra y exporta para ver los anteriores.</p>
      ) : null}

      <article className="panel filters-panel">
        <div className="filters-grid">
          <select aria-label="Acción" value={filterAction} onChange={(e) => setFilterAction(e.target.value)}>
            <option value="">Todas las acciones</option>
            {actionTypes.map((a) => <option key={a} value={a}>{getAuditActionLabel(a)}</option>)}
          </select>
          <select aria-label="Entidad" value={filterEntity} onChange={(e) => setFilterEntity(e.target.value)}>
            <option value="">Todas las entidades</option>
            {entityTypes.map((e) => <option key={e} value={e}>{getAuditEntityLabel(e)}</option>)}
          </select>
          <input
            aria-label="ID de la entidad" placeholder="ID específico"
            value={filterEntityId}
            onChange={(e) => setFilterEntityId(e.target.value.replace(/\D/g, ""))}
          />
          {(filterAction || filterEntity || filterEntityId) && (
            <button className="button button-ghost" type="button" onClick={() => { setFilterAction(""); setFilterEntity(""); setFilterEntityId(""); }}>
              Limpiar filtros
            </button>
          )}
        </div>
        {filterEntityId && (
          <p style={{ margin: "8px 0 0", fontSize: "0.78rem", color: "var(--muted)" }}>
            Filtrando por {filterEntity || "entidad"} #{filterEntityId}
          </p>
        )}
        <p style={{ margin: "8px 0 0", fontSize: "0.78rem", color: "var(--muted)" }}>
          Las exportaciones aplican estos filtros y están limitadas a 5,000 eventos más recientes.
        </p>
      </article>

      {filtered.length > 0 && (
        <GraficoBarras forma="filas" titulo="Acciones más frecuentes" descripcion="De los eventos cargados, con los filtros de arriba" unidad="Eventos" datos={frecuentes} />
      )}

      <article className="panel">
        {isLoading ? (
          <div className="empty-state">Cargando eventos…</div>
        ) : error ? (
          <div className="empty-state">Sin datos: la consulta falló.</div>
        ) : items.length === 0 ? (
          <div className="empty-state">No hay eventos registrados.</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">Sin eventos para los filtros seleccionados.</div>
        ) : (
          <div className="table-like">
            <div className="table-row table-head !grid-cols-[140px_200px_minmax(0,1fr)_70px_160px] max-[900px]:!hidden">
              <span>Fecha</span>
              <span>Acción</span>
              <span>Entidad</span>
              <span>ID</span>
              <span>Usuario</span>
            </div>
            {filtered.map((item) => (
              <div className="table-row items-center !grid-cols-[140px_200px_minmax(0,1fr)_70px_160px] max-[900px]:!grid-cols-1" key={item.id}>
                <span style={{ color: "var(--muted)", fontSize: "0.78rem", whiteSpace: "nowrap" }}>
                  {formatTs(item.created_at)}
                </span>
                <span>
                  <span
                    className={`badge ${ACTION_BADGE[item.action] ?? "badge-draft"}`}
                    style={{ fontSize: "0.68rem", borderLeft: `3px solid ${actionColor(item.action)}` }}
                  >
                    {getAuditActionLabel(item.action)}
                  </span>
                </span>
                <span className="muted-small" title={item.entity_type || undefined}>{getAuditEntityLabel(item.entity_type)}</span>
                <span className="muted-small">{item.entity_id || "—"}</span>
                <span style={{ fontSize: "0.82rem" }}>{userName(item.user_id)}</span>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}

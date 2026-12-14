"use client";

import { useState } from "react";
import { FileBarChart2, Server, Shield, Target, Ticket } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  DashboardClient,
  DashboardSummaryItem,
  exportConsolidatedReportPdf,
  exportConsolidatedReportXlsx,
  exportDevicesXlsx,
  exportLeadsXlsx,
  exportSecurityReviewPdf,
  getSecurityReviews,
  SecurityReviewItem,
  exportSecurityReviewsXlsx,
  exportSupportTicketsXlsx,
  getClients,
  getDashboardSummary,
  getLeads,
  getLastExports,
  getReportRuns,
  LeadItem,
  ReportRunItem,
} from "@/lib/api";
import { ReportCard } from "@/components/ui/report-card";
import { Button } from "@/components/ui/button";
import { QK } from "@/lib/query-keys";

export default function DashboardReportsPage() {
  const queryClient = useQueryClient();
  const [clientId, setClientId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo,   setDateTo]   = useState("");
  const [selectedReviewId, setSelectedReviewId] = useState<string>("");

  const { data: clients = [] } = useQuery<DashboardClient[]>({
    queryKey: QK.clients(),
    queryFn: () => getClients(),
  });

  const { data: runs = [] } = useQuery<ReportRunItem[]>({
    queryKey: QK.reportRuns(),
    queryFn: () => getReportRuns(),
  });

  const { data: lastExports = {} } = useQuery<Record<string, string | null>>({
    queryKey: QK.lastExports(),
    queryFn: () => getLastExports(),
  });

  const { status: leadsStatus, data: leads = [] } = useQuery<LeadItem[]>({
    queryKey: QK.leads(),
    queryFn: () => getLeads(),
  });

  const reviewFilters = clientId ? { client_id: Number(clientId) } : undefined;
  const { status: reviewsStatus, data: reviewsList = [] } = useQuery<SecurityReviewItem[]>({
    queryKey: QK.reviews(reviewFilters ?? {}),
    queryFn: () => getSecurityReviews(reviewFilters),
  });

  const summaryFilters = { client_id: clientId ? Number(clientId) : undefined };
  const { status: summaryStatus, data: summary = null } = useQuery<DashboardSummaryItem | null>({
    queryKey: QK.dashboardSummary(summaryFilters),
    queryFn: () => getDashboardSummary(summaryFilters),
  });

  // Last run per report type (keyed by first word of type)
  const lastConsolidated = runs.find((r) => r.report_id === 1) ?? null;
  const lastRunDate = lastConsolidated?.finished_at ?? lastConsolidated?.started_at;

  function trackExport(type: string) {
    const now = new Date().toISOString();
    queryClient.setQueryData<Record<string, string | null>>(QK.lastExports(), (prev = {}) => ({
      ...prev,
      [type]: now,
    }));
  }
  const lastExportFor = (type: string): ReportRunItem | null => {
    const ts = lastExports[type];
    return ts ? { id: 0, report_id: 0, status: "success", finished_at: ts } : null;
  };

  const filters = {
    client_id: clientId ? Number(clientId) : undefined,
    date_from: dateFrom || undefined,
    date_to:   dateTo   || undefined,
  };

  return (
    <section className="page-stack">

      <div className="section-heading"><h2>Centro de reportes</h2></div>
      <div className="panel filter-bar">
        <label className="form-field">
          Cliente
          <select value={clientId} onChange={(e) => { setClientId(e.target.value); setSelectedReviewId(""); }}>
            <option value="">Todos los clientes</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
          </select>
        </label>
        <label className="form-field">
          Desde
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label className="form-field">
          Hasta
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        <Button variant="ghost" onClick={() => { setClientId(""); setDateFrom(""); setDateTo(""); setSelectedReviewId(""); }}>Limpiar</Button>
      </div>
      <div className="card-grid report-grid">
        <ReportCard
          status={summaryStatus}
          icon={FileBarChart2}
          title="Reporte consolidado"
          description={clientId ? "Resumen de revisiones, hallazgos, tickets y activos del cliente." : "Elige un cliente para descargar el resumen de revisiones, hallazgos, tickets y activos."}
          meta={[
            { label: "Tickets",  value: summary?.tickets.total     ?? "—" },
            { label: "Activos",  value: summary?.inventory.total_devices ?? "—" },
            { label: "Revisiones", value: summary?.reviews.total_executed ?? "—" },
          ]}
          lastRun={lastRunDate && (!lastExports.consolidated || lastRunDate > lastExports.consolidated) ? lastConsolidated : lastExportFor("consolidated")}
          disabled={!clientId}
          onPdf={async () => { await exportConsolidatedReportPdf({ ...filters, client_id: Number(clientId) }); trackExport("consolidated"); }}
          onXlsx={async () => { await exportConsolidatedReportXlsx({ ...filters, client_id: Number(clientId) }); trackExport("consolidated"); }}
        />

        <ReportCard
          status={summaryStatus}
          icon={Server}
          title="Inventario de activos"
          description="Dispositivos por estado, tipo, consola asignada y sede."
          meta={[
            { label: "Total",     value: summary?.inventory.total_devices  ?? "—" },
            { label: "Activos",   value: summary?.inventory.by_status?.["active"] ?? "—" },
            { label: "Consolas",  value: summary?.inventory.active_consoles ?? "—" },
          ]}
          lastRun={lastExportFor("devices")}
          onXlsx={async () => { await exportDevicesXlsx({ client_id: filters.client_id }); trackExport("devices"); }}
        />

        <ReportCard
          status={summaryStatus}
          icon={Ticket}
          title="Tickets de soporte"
          description="Historial de tickets por estado, prioridad y cliente. Incluye SLA y tiempos de resolución."
          meta={[
            { label: "Total",     value: summary?.tickets.total       ?? "—" },
            { label: "Abiertos",  value: summary?.tickets.open_count  ?? "—" },
            { label: "Cerrados",  value: summary?.tickets.closed_count ?? "—" },
          ]}
          lastRun={lastExportFor("tickets")}
          onXlsx={async () => { await exportSupportTicketsXlsx(filters); trackExport("tickets"); }}
        />

        <ReportCard
          status={summaryStatus}
          icon={Shield}
          title="Revisiones de seguridad"
          description="Agenda de revisiones ejecutadas, tasa de cumplimiento, hallazgos por severidad y recomendaciones."
          meta={[
            { label: "Programadas", value: summary?.reviews.total_scheduled  ?? "—" },
            { label: "Ejecutadas",  value: summary?.reviews.total_executed   ?? "—" },
            { label: "Tasa",        value: summary ? `${summary.reviews.execution_rate_pct}%` : "—" },
          ]}
          lastRun={lastExportFor("reviews")}
          onXlsx={async () => { await exportSecurityReviewsXlsx(filters); trackExport("reviews"); }}
        />

        <ReportCard
          icon={Shield}
          title="Informe de seguridad"
          description="Resumen ejecutivo, lista de verificación y hallazgos de una revisión."
          status={reviewsStatus}
          lastRun={lastExportFor("review-pdf")}
          disabled={reviewsStatus !== "success" || !reviewsList.some((item) => String(item.id) === selectedReviewId)}
          onPdf={async () => { await exportSecurityReviewPdf(Number(selectedReviewId)); trackExport("review-pdf"); }}
        >
          {reviewsList.length === 0 ? <p className="card-copy">Sin datos. Todavía no hay revisiones para esta selección.</p> : (
            <label className="form-field">
              Revisión
              <select value={selectedReviewId} onChange={(e) => setSelectedReviewId(e.target.value)}>
                <option value="">Selecciona una revisión</option>
              {reviewsList.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.id} · {clients.find((c) => c.id === r.client_id)?.company_name || `Cliente ${r.client_id}`}{r.findings_count != null ? ` · ${r.findings_count} hallazgo${r.findings_count !== 1 ? "s" : ""}` : ""}
                </option>
              ))}
              </select>
            </label>
          )}
        </ReportCard>

        <ReportCard
          status={leadsStatus}
          icon={Target}
          title="Pipeline comercial"
          description="Posibles clientes por etapa, tasa de conversión y datos de contacto."
          meta={[
            { label: "Total leads", value: leads.length },
            { label: "Ganados",     value: leads.filter((l) => l.status === "CLOSED_WON").length },
            { label: "En propuesta", value: leads.filter((l) => l.status === "PROPOSAL").length },
          ]}
          lastRun={lastExportFor("pipeline")}
          onXlsx={async () => { await exportLeadsXlsx({ date_from: dateFrom || undefined, date_to: dateTo || undefined }); trackExport("pipeline"); }}
        />

      </div>

      {/* Findings breakdown panel */}
      {summary && Object.keys(summary.findings.by_severity).length > 0 && (
        <article className="panel">
          <div className="panel-head">
            <div><p className="eyebrow">Vista previa</p><h3>Hallazgos que incluirá el reporte consolidado</h3></div>
            <span className="muted-small">{summary.findings.total} total</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(["critical", "high", "medium", "low", "info"] as const)
              .filter((sev) => summary.findings.by_severity[sev] !== undefined)
              .map((sev) => {
              const count = summary.findings.by_severity[sev] as number;
              const total = summary.findings.total || 1;
              const pct = Math.round((count / total) * 100);
              const color = sev === "critical" ? "var(--danger)" : sev === "high" ? "var(--warning)" : sev === "medium" ? "#F59E0B" : sev === "low" ? "var(--success)" : "#3B82F6";
              return (
                <div key={sev} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 60, fontSize: "0.78rem", color: "var(--muted)", textTransform: "capitalize" }}>{sev}</span>
                  <div style={{ flex: 1, background: "var(--line)", borderRadius: 4, height: 8, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 4, transition: "width 0.4s ease" }} />
                  </div>
                  <span style={{ width: 32, textAlign: "right", fontSize: "0.82rem", fontWeight: 600, color }}>{count}</span>
                </div>
              );
            })}
          </div>
        </article>
      )}

    </section>
  );
}

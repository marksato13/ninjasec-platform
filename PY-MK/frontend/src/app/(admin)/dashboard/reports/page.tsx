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
  getDevices,
  getMe,
  getMiAcceso,
  getMisMenus,
  getSupportTickets,
  getDashboardSummary,
  getLeads,
  getLastExports,
  LeadItem,
} from "@/lib/api";
import { ReportCard } from "@/components/ui/report-card";
import { Button } from "@/components/ui/button";
import { capsulaActiva } from "@/lib/capsulas";
import { QK } from "@/lib/query-keys";
import { inReportRange, reportRange, ticketStats } from "@/lib/dashboard-filters";

type ReportAccess = {
  clients: boolean;
  devices: boolean;
  tickets: boolean;
  reviews: boolean;
  leads: boolean;
  consolidated: boolean;
  exportConsolidated: boolean;
};

type ReportScope = {
  organizationId: number | null;
  userId: number;
  role: string;
  families: string[];
  access: ReportAccess;
};

export default function DashboardReportsPage() {
  const user = useQuery({ queryKey: QK.me(), queryFn: getMe, retry: false });
  const nav = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, retry: false });
  const supervisor = user.data?.role === "super_admin";
  const admin = user.data?.role === "admin";
  const permissions = useQuery({ queryKey: QK.myAccess(), queryFn: getMiAcceso, enabled: admin, retry: false });
  const denied = <p className="state-panel" role="alert">Reportes no está disponible con tus accesos actuales.</p>;
  if (user.isError || nav.isError || (admin && permissions.isError)) return (
    <div className="state-panel" role="alert">
      No se pudieron verificar tus accesos a Reportes.
      <Button variant="ghost" onClick={() => {
        if (user.isError) void user.refetch();
        if (nav.isError) void nav.refetch();
        if (admin && permissions.isError) void permissions.refetch();
      }}>Reintentar</Button>
    </div>
  );
  if (!user.isSuccess || !nav.isSuccess || (admin && !permissions.isSuccess)) {
    return <p role="status">Consultando tus accesos…</p>;
  }
  if ((!supervisor && !admin) || user.data.role !== nav.data.role ||
      (admin && permissions.data?.role !== user.data.role)) return denied;
  const allowed = (section: string) => {
    const path = `/dashboard/${section}`;
    const level = permissions.data?.menus[path];
    return nav.data.staff?.includes(path) === true && !nav.data.blocked.includes(path)
      && (supervisor || level === "read" || level === "write");
  };
  if (!allowed("reports")) return denied;
  const security = nav.data.families.includes("sec");
  const devices = security && allowed("devices");
  const reviews = security && allowed("security-reviews");
  const tickets = allowed("support-tickets");
  const leads = allowed("leads");
  if (!devices && !reviews && !tickets && !leads) return denied;
  const clients = allowed("clients") && (devices || reviews || tickets);
  // La cápsula controla la pantalla de telemetría. El resumen también incluye
  // consolas, de modo que siempre se comprueba el nivel de su módulo.
  const integrationLevel = permissions.data?.modules.integrations;
  const integrations = capsulaActiva("telemetria") ? allowed("integrations") :
    !nav.data.blocked.includes("/dashboard/integrations") &&
      (supervisor || integrationLevel === "read" || integrationLevel === "write");
  const consolidated = clients && devices && reviews && tickets && integrations;
  const exportConsolidated = consolidated && (supervisor || permissions.data?.capabilities.includes("reports.export") === true);
  const access = { clients, devices, reviews, tickets, leads, consolidated, exportConsolidated };
  const scope = {
    organizationId: user.data.organization_id ?? null,
    userId: user.data.id, role: user.data.role, families: nav.data.families, access,
  };
  return <Reports key={JSON.stringify(scope)} scope={scope} />;
}

function Reports({ scope }: { scope: ReportScope }) {
  const { access } = scope;
  const queryClient = useQueryClient();
  const [clientId, setClientId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo,   setDateTo]   = useState("");
  const [selectedReviewId, setSelectedReviewId] = useState<string>("");

  const clientQuery = useQuery<DashboardClient[]>({
    queryKey: [...QK.clients(), scope], queryFn: () => getClients(), enabled: access.clients,
  });
  const clients = access.clients && clientQuery.isSuccess ? clientQuery.data : [];
  const selectedClient = clientId ? Number(clientId) : undefined;
  const history = useQuery({
    queryKey: QK.lastExports({ ...scope, clientId: selectedClient }),
    queryFn: () => getLastExports(selectedClient),
  });
  const lastExports = history.isSuccess ? history.data : undefined;
  const { status: leadsStatus, data: allLeads = [] } = useQuery<LeadItem[]>({
    queryKey: [...QK.leads(), scope], queryFn: () => getLeads(), enabled: access.leads,
  });

  const reviewFilters = selectedClient ? { client_id: selectedClient } : undefined;
  const { status: reviewsStatus, data: allReviews = [] } = useQuery<SecurityReviewItem[]>({
    queryKey: [...QK.reviews(reviewFilters ?? {}), scope],
    queryFn: () => getSecurityReviews(reviewFilters),
    enabled: access.reviews,
  });

  const period = reportRange(dateFrom, dateTo);
  const filters = { ...period, client_id: selectedClient };
  const leads = access.leads ? allLeads.filter(lead => inReportRange(lead.created_at, period)) : [];
  const reviewsList = access.reviews ? allReviews.filter(review => inReportRange(review.scheduled_at, period)) : [];
  const summaryQuery = useQuery<DashboardSummaryItem>({
    queryKey: [...QK.dashboardSummary(filters), scope],
    queryFn: () => getDashboardSummary(filters),
    enabled: period !== null && access.consolidated,
  });
  const summaryStatus = summaryQuery.status;
  const summary = access.consolidated && summaryQuery.isSuccess ? summaryQuery.data : null;

  // El resumen global contiene varias fuentes. Con permisos parciales solo se
  // consulta el módulo visible, incluso si el resumen anterior sigue en caché.
  const ticketQuery = useQuery({
    queryKey: [...QK.tickets(filters), scope], queryFn: () => getSupportTickets(filters),
    enabled: period !== null && access.tickets && !access.consolidated,
  });
  const deviceQuery = useQuery({
    queryKey: [...QK.devices(reviewFilters), scope], queryFn: () => getDevices(reviewFilters),
    enabled: access.devices && !access.consolidated,
  });
  const tickets = access.consolidated ? summary?.tickets :
    access.tickets && ticketQuery.isSuccess ? ticketStats(ticketQuery.data) : null;
  const devices = !access.consolidated && access.devices && deviceQuery.isSuccess ? deviceQuery.data : undefined;
  const executed = reviewsList.filter(item => item.executed_at).length;
  const reviews = access.consolidated ? summary?.reviews : {
    total_scheduled: reviewsList.length, total_executed: executed,
    execution_rate_pct: reviewsList.length ? Math.round(executed * 1000 / reviewsList.length) / 10 : 0,
  };

  async function generateReport(download: Promise<void>) {
    await download;
    // Una consulta iniciada antes de la generación puede devolver la fecha anterior.
    await queryClient.cancelQueries({ queryKey: QK.lastExports() });
    void queryClient.invalidateQueries({ queryKey: QK.lastExports() });
    void queryClient.invalidateQueries({ queryKey: QK.reportRuns() });
    void queryClient.invalidateQueries({ queryKey: QK.reports() });
  }

  return (
    <section className="page-stack">

      <div className="section-heading"><h2>Centro de reportes</h2></div>
      <div className="panel filter-bar">
        {access.clients && <label className="form-field">
          Cliente
          <select value={clientId} onChange={(e) => { setClientId(e.target.value); setSelectedReviewId(""); }}>
            <option value="">Todos los clientes</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
          </select>
        </label>}
        {access.clients && clientQuery.isError && <p role="alert">No se pudo cargar el filtro de clientes.</p>}
        <label className="form-field">
          Desde
          <input type="date" value={dateFrom} max={dateTo || undefined} aria-invalid={!period} onChange={(e) => { setDateFrom(e.target.value); setSelectedReviewId(""); }} />
        </label>
        <label className="form-field">
          Hasta
          <input type="date" value={dateTo} min={dateFrom || undefined} aria-invalid={!period} onChange={(e) => { setDateTo(e.target.value); setSelectedReviewId(""); }} />
        </label>
        <Button variant="ghost" onClick={() => { setClientId(""); setDateFrom(""); setDateTo(""); setSelectedReviewId(""); }}>Limpiar</Button>
      </div>
      {!period ? (
        <p className="form-error" role="alert">Elige un rango válido. La fecha final debe ser igual o posterior a la inicial.</p>
      ) : (
      <>
      <p className="muted-small">El periodo incluye ambos días completos en hora de Lima. Cada reporte incluye solo las fuentes habilitadas para tu perfil.</p>
      {history.isPending && <p className="muted-small" role="status">Consultando el historial de exportaciones…</p>}
      {history.isError && (
        <div className="state-panel" role="alert">
          No se pudo consultar el historial de exportaciones.
          <Button variant="ghost" onClick={() => void history.refetch()}>Reintentar</Button>
        </div>
      )}
      <div className="card-grid report-grid">
        {access.consolidated && <ReportCard
          status={summaryStatus}
          icon={FileBarChart2}
          title="Reporte consolidado"
          description={!access.exportConsolidated ? "Solo consulta. La exportación consolidada requiere un permiso adicional." : clientId ? "Revisiones, hallazgos y tickets del periodo, junto con el inventario actual del cliente." : "Elige un cliente para descargar el resumen de revisiones, hallazgos, tickets y activos."}
          meta={[
            { label: "Tickets",  value: summary?.tickets.total     ?? "—" },
            { label: "Inventario actual",  value: summary?.inventory.total_devices ?? "—" },
            { label: "Revisiones", value: summary?.reviews.total_scheduled ?? "—" },
          ]}
          lastExportAt={lastExports?.consolidated}
          disabled={!clientId || summaryStatus !== "success" || !access.exportConsolidated}
          onPdf={!access.exportConsolidated ? undefined : () => generateReport(exportConsolidatedReportPdf({ ...filters, client_id: Number(clientId) }))}
          onXlsx={!access.exportConsolidated ? undefined : () => generateReport(exportConsolidatedReportXlsx({ ...filters, client_id: Number(clientId) }))}
        />}

        {access.devices && <ReportCard
          status={access.consolidated ? summaryStatus : deviceQuery.status}
          icon={Server}
          title="Inventario de activos"
          description="Inventario actual del cliente seleccionado, independiente del periodo."
          meta={[
            { label: "Total",     value: summary?.inventory.total_devices ?? devices?.length ?? "—" },
            { label: "Activos",   value: (summary ? summary.inventory.by_status.active ?? 0 : devices?.filter(d => d.status === "active").length) ?? "—" },
            ...(summary ? [{ label: "Consolas", value: summary.inventory.active_consoles }] : []),
          ]}
          lastExportAt={lastExports?.devices}
          onXlsx={() => generateReport(exportDevicesXlsx({ client_id: filters.client_id }))}
        />}

        {access.tickets && <ReportCard
          status={access.consolidated ? summaryStatus : ticketQuery.status}
          icon={Ticket}
          title="Tickets de soporte"
          description="Estado actual de los tickets abiertos durante el periodo. Los pendientes y en progreso cuentan como abiertos."
          meta={[
            { label: "Total",     value: tickets?.total ?? "—" },
            { label: "Abiertos",  value: tickets?.open_count ?? "—" },
            { label: "Resueltos o cerrados",  value: tickets?.closed_count ?? "—" },
          ]}
          lastExportAt={lastExports?.tickets}
          onXlsx={() => generateReport(exportSupportTicketsXlsx(filters))}
        />}

        {access.reviews && <ReportCard
          status={access.consolidated ? summaryStatus : reviewsStatus}
          icon={Shield}
          title="Revisiones de seguridad"
          description="Agenda de revisiones ejecutadas, tasa de cumplimiento, hallazgos por severidad y recomendaciones."
          meta={[
            { label: "Programadas", value: reviews?.total_scheduled ?? "—" },
            { label: "Ejecutadas",  value: reviews?.total_executed ?? "—" },
            { label: "Tasa",        value: reviews ? `${reviews.execution_rate_pct}%` : "—" },
          ]}
          lastExportAt={lastExports?.reviews}
          onXlsx={() => generateReport(exportSecurityReviewsXlsx(filters))}
        />}

        {access.reviews && <ReportCard
          icon={Shield}
          title="Informe de seguridad"
          description="Resumen ejecutivo, lista de verificación y hallazgos de una revisión."
          status={reviewsStatus}
          lastExportAt={lastExports?.["review-pdf"]}
          disabled={reviewsStatus !== "success" || !reviewsList.some((item) => String(item.id) === selectedReviewId)}
          onPdf={() => generateReport(exportSecurityReviewPdf(Number(selectedReviewId)))}
        >
          {reviewsList.length === 0 ? <p className="card-copy">Sin datos. Todavía no hay revisiones para esta selección.</p> : (
            <label className="form-field">
              Revisión
              <select value={selectedReviewId} onChange={(e) => setSelectedReviewId(e.target.value)}>
                <option value="">Selecciona una revisión</option>
                {reviewsList.map((review) => {
                  const name = clients.find((client) => client.id === review.client_id)?.company_name;
                  const count = review.findings_count;
                  return (
                    <option key={review.id} value={review.id}>
                      #{review.id}{name && " · " + name}
                      {count != null && " · " + count + (count === 1 ? " hallazgo" : " hallazgos")}
                    </option>
                  );
                })}
              </select>
            </label>
          )}
        </ReportCard>}

        {access.leads && <ReportCard
          status={leadsStatus}
          icon={Target}
          title="Pipeline comercial"
          description="Estado actual de los leads registrados en el periodo. Incluye todas las empresas."
          meta={[
            { label: "Total leads", value: leads.length },
            { label: "Ganados",     value: leads.filter((l) => l.status === "CLOSED_WON").length },
            { label: "En propuesta", value: leads.filter((l) => l.status === "PROPOSAL").length },
          ]}
          lastExportAt={lastExports?.pipeline}
          onXlsx={() => generateReport(exportLeadsXlsx(period))}
        />}

      </div>

      {/* Hallazgos de las revisiones programadas en el periodo. */}
      {summary && Object.keys(summary.findings.by_severity).length > 0 && (
        <article className="panel">
          <div className="panel-head">
            <div><p className="eyebrow">Vista previa</p><h3>Hallazgos de las revisiones del periodo</h3></div>
            <span className="muted-small">{summary.findings.total} total</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(["critical", "high", "medium", "low", "info"] as const)
              .filter((sev) => summary.findings.by_severity[sev] !== undefined)
              .map((sev) => {
              const count = summary.findings.by_severity[sev] as number;
              const total = summary.findings.total || 1;
              const pct = Math.round((count / total) * 100);
              const color = sev === "critical" ? "var(--danger)" : sev === "high" ? "var(--warning)" : sev === "medium" ? "#F59E0B" : sev === "low" ? "var(--success)" : "#0098E0";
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
      </>
      )}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HomepageManager } from "@/components/dashboard/homepage-manager";
import { ServiceCard } from "@/components/ui/service-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FolderPlus, Inbox, Layers, Plus, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

import {
  createService,
  convertServiceRequest,
  createServiceRequest,
  DashboardClient,
  deleteService,
  getClients,
  getProjectTypes,
  getServiceRequests,
  getServices,
  ProjectTypeItem,
  ServiceItem,
  ServiceRequestItem,
  updateServiceRequestStatus,
} from "@/lib/api";
import { confirmDelete, notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser } from "@/lib/auth";
import { useLineas } from "@/lib/hooks/use-lineas";
import { QK } from "@/lib/query-keys";
import { Modal } from "@/components/ui/modal";
import { AvisoModo, ChipLinea } from "@/components/dashboard/chip-linea";
import { getAreas } from "@/lib/api";
import { lineaDeArea, mapaDeAreas } from "@/lib/lineas";
import { useModo, visibleEnModo } from "@/lib/modo";

// ── Status config ─────────────────────────────────────────────────────────────
const STATUS_CFG: Record<string, { label: string; cls: string; next: string[] }> = {
  NEW:    { label: "Nuevo",       cls: "badge-pending",  next: ["REVIEW", "CLOSED"] },
  REVIEW: { label: "En revisión", cls: "badge-draft",    next: ["CLOSED"]           },
  CLOSED: { label: "Cerrado",     cls: "badge-archived", next: []                   },
};

function relDate(iso?: string | null) {
  if (!iso) return "—";
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (diff === 0) return "hoy";
  if (diff === 1) return "ayer";
  if (diff < 30)  return `hace ${diff}d`;
  return `hace ${Math.floor(diff / 30)}m`;
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function DashboardServicesPage() {
  const currentUser  = getStoredUser();
  const isSuperAdmin = currentUser?.role === "super_admin";
  const isAdmin      = currentUser?.role === "admin" || isSuperAdmin;
  const queryClient  = useQueryClient();

  const [requestService, setRequestService] = useState<ServiceItem | null>(null);
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [sending, setSending] = useState(false);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterServiceId, setFilterServiceId] = useState<number | null>(null);
  const requestsRef = useRef<HTMLElement>(null);
  const [createOpen, setCreateOpen]   = useState(false);
  const [createForm, setCreateForm]   = useState({ title: "", category: "", summary: "", description: "", price_label: "", is_public: true, active: true });
  const [createSaving, setCreateSaving] = useState(false);
  const [convertReq, setConvertReq] = useState<ServiceRequestItem | null>(null);
  const [convertForm, setConvertForm] = useState({ project_type_id: "", client_id: "", name: "" });
  const [converting, setConverting] = useState(false);

  const { data: services = [], isLoading, isError, refetch } = useQuery<ServiceItem[]>({
    queryKey: QK.services(),
    queryFn: () => getServices(),
  });

  // Modo Ninja Sec / Ninja Dev (plan 34). El servicio toma la línea de su área;
  // mientras el backend no devuelva area_id, cuenta para las dos.
  const modo = useModo();
  const { data: areas } = useQuery({ queryKey: QK.areas(), queryFn: getAreas, enabled: isAdmin });
  const areasPorId = mapaDeAreas(areas);
  const activos = services.filter((s) => s.active);
  const activosDelModo = activos.filter((s) => visibleEnModo(lineaDeArea(s.area_id, areasPorId), modo));

  const { data: todasSolicitudes, isError: requestError, isLoading: loadingRequests } = useQuery<ServiceRequestItem[]>({
    queryKey: QK.serviceRequests(),
    queryFn: () => getServiceRequests(),
    enabled: isAdmin,
  });

  const { nombre: nombreLinea, enModo } = useLineas();
  const requests = useMemo(() => (todasSolicitudes ?? []).filter((r) => enModo(r.line_id)), [todasSolicitudes, enModo]);

  const { data: projectTypes = [] } = useQuery<ProjectTypeItem[]>({
    queryKey: QK.projectTypes(),
    queryFn: () => getProjectTypes(),
    enabled: isAdmin && !!convertReq,
  });

  const { data: clients = [] } = useQuery<DashboardClient[]>({
    queryKey: QK.clients(),
    queryFn: () => getClients(),
    enabled: isAdmin && !!convertReq && !convertReq.client_id,
  });

  const serviceMap = useMemo(() => {
    const m: Record<number, string> = {};
    services.forEach((s) => { m[s.id] = s.title; });
    return m;
  }, [services]);

  const filteredRequests = useMemo(() =>
    requests.filter((r) => (!filterStatus || r.status === filterStatus) && (filterServiceId === null || r.service_id === filterServiceId)),
  [requests, filterStatus, filterServiceId]);

  const requestCountByService = useMemo(() => {
    const m: Record<number, number> = {};
    requests.forEach((r) => { m[r.service_id] = (m[r.service_id] ?? 0) + 1; });
    return m;
  }, [requests]);

  function showRequestsFor(serviceId: number) {
    setFilterServiceId(serviceId);
    requestsRef.current?.scrollIntoView({ block: "start" });
  }

  // KPIs
  const newCount    = requests.filter((r) => r.status === "NEW").length;
  const reviewCount = requests.filter((r) => r.status === "REVIEW").length;

  async function handleRequest() {
    if (!requestService || !form.name || !form.email) return;
    setSending(true);
    try {
      const created = await createServiceRequest({
        service_id:      requestService.id,
        requester_name:  form.name,
        requester_email: form.email,
        message:         form.message || null,
        request_type:    requestService.category || null,
      });
      queryClient.setQueryData<ServiceRequestItem[]>(QK.serviceRequests(), (prev = []) => [created, ...prev]);
      notifySuccess("Solicitud enviada", `Nos pondremos en contacto a ${form.email}`);
      setRequestService(null);
      setForm({ name: "", email: "", message: "" });
    } catch (err) {
      notifyError("No se pudo enviar", err instanceof Error ? err.message : undefined);
    } finally {
      setSending(false);
    }
  }

  async function handleCreateService() {
    if (!createForm.title || !currentUser) return;
    setCreateSaving(true);
    const slug = createForm.title.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    try {
      const created = await createService({
        title:       createForm.title,
        slug,
        category:    createForm.category || null,
        summary:     createForm.summary || null,
        description: createForm.description || null,
        price_label: createForm.price_label || null,
        is_public:   createForm.is_public,
        active:      createForm.active,
      });
      queryClient.setQueryData<ServiceItem[]>(QK.services(), (prev = []) => [...prev, created]);
      notifySuccess("Servicio creado");
      void queryClient.invalidateQueries({ queryKey: QK.managedHighlights() });
      setCreateOpen(false);
      setCreateForm({ title: "", category: "", summary: "", description: "", price_label: "", is_public: true, active: true });
    } catch (err) {
      notifyError("No se pudo crear", err instanceof Error ? err.message : undefined);
    } finally {
      setCreateSaving(false);
    }
  }

  async function handleDeleteService(service: ServiceItem) {
    const confirmed = await confirmDelete({ title: `¿Eliminar "${service.title}"?`, text: "Se eliminará del catálogo." });
    if (!confirmed) return;
    try {
      await deleteService(service.id);
      queryClient.setQueryData<ServiceItem[]>(QK.services(), (prev = []) => prev.filter((s) => s.id !== service.id));
      notifySuccess("Servicio eliminado");
      void queryClient.invalidateQueries({ queryKey: QK.managedHighlights() });
      void queryClient.invalidateQueries({ queryKey: QK.highlights() });
    } catch (err) {
      notifyError("No se pudo eliminar", err instanceof Error ? err.message : undefined);
    }
  }

  async function handleStatusChange(req: ServiceRequestItem, newStatus: string) {
    try {
      const updated = await updateServiceRequestStatus(req.id, newStatus);
      queryClient.setQueryData<ServiceRequestItem[]>(QK.serviceRequests(), (prev = []) =>
        prev.map((r) => r.id === req.id ? updated : r)
      );
      notifySuccess("Estado actualizado");
    } catch (err) {
      notifyError("No se pudo actualizar", err instanceof Error ? err.message : undefined);
    }
  }

  async function handleConvert() {
    if (!convertReq || !convertForm.project_type_id) return;
    if (!convertReq.client_id && !convertForm.client_id) {
      notifyError("Falta el cliente", "La solicitud llegó del formulario público: elige a qué cliente pertenece.");
      return;
    }
    setConverting(true);
    try {
      const updated = await convertServiceRequest(convertReq.id, {
        project_type_id: Number(convertForm.project_type_id),
        client_id: convertReq.client_id ? null : Number(convertForm.client_id),
        name: convertForm.name.trim() || null,
      });
      queryClient.setQueryData<ServiceRequestItem[]>(QK.serviceRequests(), (prev = []) =>
        prev.map((r) => r.id === updated.id ? updated : r)
      );
      queryClient.invalidateQueries({ queryKey: QK.projects() });
      notifySuccess("Proyecto creado", `La solicitud quedó enlazada al proyecto #${updated.project_id}.`);
      setConvertReq(null);
      setConvertForm({ project_type_id: "", client_id: "", name: "" });
    } catch (err) {
      notifyError("No se pudo convertir", err instanceof Error ? err.message : undefined);
    } finally {
      setConverting(false);
    }
  }

  return (
    <section className="page-stack">
      <div className="section-heading">
        <h2>Servicios</h2>
        {isAdmin && (
          <Button onClick={() => setCreateOpen(true)}><Plus size={18} aria-hidden="true" />Nuevo servicio</Button>
        )}
      </div>

      {isSuperAdmin && <HomepageManager />}
      <section aria-label="Catálogo de servicios">
        <AvisoModo modo={modo} visibles={activosDelModo.length} total={activos.length} />
        {isLoading ? <Skeleton label="Cargando catálogo" /> : isError ? (
          <EmptyState icon={Layers} title="No se pudo cargar el catálogo" action={{ label: "Reintentar", onClick: () => void refetch() }} />
        ) : activosDelModo.length === 0 ? (
          <EmptyState
            icon={Layers}
            title={services.length ? "Sin servicios activos en esta vista" : "Aún no hay servicios"}
            description="Los clientes podrán consultar el catálogo y enviar solicitudes desde el portal."
            action={isAdmin ? { label: "Nuevo servicio", onClick: () => setCreateOpen(true) } : undefined}
          />
        ) : (
          <div className="card-grid">
            {activosDelModo.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                provider={<ChipLinea linea={lineaDeArea(service.area_id, areasPorId)} />}
                onDelete={isSuperAdmin ? () => void handleDeleteService(service) : undefined}
              >
                {isAdmin ? (
                  <Button variant="secondary" onClick={() => showRequestsFor(service.id)}>
                    <Inbox size={18} aria-hidden="true" /> Ver solicitudes
                    <span className="badge">{todasSolicitudes ? requestCountByService[service.id] ?? 0 : "—"}</span>
                  </Button>
                ) : (
                  <Button onClick={() => setRequestService(service)}>Solicitar cotización</Button>
                )}
              </ServiceCard>
            ))}
          </div>
        )}
      </section>

      {/* ── REQUESTS (admin only) ── */}
      {isAdmin && (
        <article className="panel" ref={requestsRef} style={{ scrollMarginTop: 80 }}>
          <div className="panel-head">
            <div><p className="eyebrow">Gestión</p><h3>Solicitudes recibidas</h3><AvisoModo modo={modo} visibles={requests.length} total={todasSolicitudes?.length ?? 0} /></div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              {filterServiceId !== null && (
                <button className="button button-ghost button-sm" type="button" onClick={() => setFilterServiceId(null)} style={{ gap: 6 }}>
                  {serviceMap[filterServiceId] ?? "Servicio"} <X size={12} aria-label="Quitar filtro" />
                </button>
              )}
              {newCount > 0 && <span className="badge badge-pending">{newCount} nuevas</span>}
              {reviewCount > 0 && <span className="badge badge-draft">{reviewCount} en revisión</span>}
              <select aria-label="Estado de la solicitud" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={{ fontSize: "0.82rem" }}>
                <option value="">Todos</option>
                <option value="NEW">Nuevo</option>
                <option value="REVIEW">En revisión</option>
                <option value="CLOSED">Cerrado</option>
              </select>
            </div>
          </div>

          {loadingRequests ? <Skeleton label="Cargando solicitudes" /> : requestError ? (
            <p className="form-error" role="alert">No se pudieron cargar las solicitudes.</p>
          ) : filteredRequests.length === 0 ? (
            <div className="empty-state">
              {filterStatus ? `Sin solicitudes con estado "${STATUS_CFG[filterStatus]?.label ?? filterStatus}".` : filterServiceId !== null ? "Este servicio aún no recibe solicitudes." : "No hay solicitudes recibidas aún."}
            </div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head !grid-cols-[minmax(0,1fr)_150px_minmax(0,1.2fr)_100px_90px_190px] max-[1100px]:!hidden">
                <span>Solicitante</span>
                <span>Servicio</span>
                <span>Mensaje</span>
                <span>Estado</span>
                <span>Fecha</span>
                <span>Acción</span>
              </div>
              {filteredRequests.map((req) => {
                const cfg  = STATUS_CFG[req.status] ?? { label: req.status, cls: "badge-draft", next: [] };
                return (
                  <div className="table-row items-center [overflow-wrap:anywhere] !grid-cols-[minmax(0,1fr)_150px_minmax(0,1.2fr)_100px_90px_190px] max-[1100px]:!grid-cols-1" key={req.id}>
                    <span>
                      <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>{req.requester_name}</div>
                      <div style={{ color: "var(--muted)", fontSize: "0.73rem" }}>{req.requester_email}</div>
                    </span>
                    <span style={{ fontSize: "0.82rem" }}>{serviceMap[req.service_id] ?? `#${req.service_id}`}{nombreLinea(req.line_id) ? <><br /><span className="tag">{nombreLinea(req.line_id)}</span></> : null}</span>
                    <span className="muted-small">
                      {req.message || "—"}
                    </span>
                    <span><span className={`badge ${cfg.cls}`}>{cfg.label}</span></span>
                    <span style={{ color: "var(--muted)", fontSize: "0.75rem" }}>{relDate(req.created_at)}</span>
                    <span style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {req.project_id ? (
                        <Link className="button button-sm button-secondary" href={`/dashboard/projects/${req.project_id}`}>
                          Proyecto #{req.project_id}
                        </Link>
                      ) : (
                        <button type="button" className="button button-sm button-primary" style={{ gap: 4 }}
                          onClick={() => { setConvertReq(req); setConvertForm({ project_type_id: "", client_id: "", name: "" }); }}
                        >
                          <FolderPlus size={12} /> Convertir en proyecto
                        </button>
                      )}
                      {!req.project_id && cfg.next.map((ns) => (
                        <button key={ns} type="button"
                          className={`button button-sm ${ns === "CLOSED" ? "button-ghost" : "button-secondary"}`}
                          onClick={() => handleStatusChange(req, ns)}
                        >
                          {STATUS_CFG[ns]?.label ?? ns}
                        </button>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      )}

      {/* ── CONVERT REQUEST MODAL ── */}
      <Modal isOpen={!!convertReq} title="Convertir solicitud en proyecto" onClose={() => setConvertReq(null)}>
        {convertReq && (
          <div className="entity-form">
            <p className="muted-small" style={{ margin: 0 }}>
              {convertReq.requester_name} pidió <strong>{serviceMap[convertReq.service_id] ?? `el servicio #${convertReq.service_id}`}</strong>.
              El proyecto se crea en planificación, con el área del servicio, y la solicitud queda cerrada y enlazada.
            </p>
            <select aria-label="Tipo de proyecto" value={convertForm.project_type_id} onChange={(e) => setConvertForm((f) => ({ ...f, project_type_id: e.target.value }))}>
              <option value="">Tipo de proyecto *</option>
              {projectTypes.filter((t) => t.is_active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {!convertReq.client_id && (
              <select aria-label="Cliente" value={convertForm.client_id} onChange={(e) => setConvertForm((f) => ({ ...f, client_id: e.target.value }))}>
                <option value="">Cliente * (llegó del formulario público)</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.company_name}</option>)}
              </select>
            )}
            <input
              value={convertForm.name}
              onChange={(e) => setConvertForm((f) => ({ ...f, name: e.target.value }))}
              aria-label="Nombre del proyecto (opcional)" placeholder="Nombre del proyecto (opcional)"
              maxLength={160}
            />
            <button className="button button-primary" type="button" disabled={converting || !convertForm.project_type_id} onClick={handleConvert}>
              {converting ? "Creando proyecto…" : "Crear proyecto"}
            </button>
          </div>
        )}
      </Modal>

      {/* ── CREATE SERVICE MODAL ── */}
      <Modal isOpen={createOpen} title="Nuevo servicio" onClose={() => setCreateOpen(false)}>
        <div className="entity-form">
          <label className="form-field">Nombre del servicio *
            <input required
              value={createForm.title}
              onChange={(e) => setCreateForm((f) => ({ ...f, title: e.target.value }))}
            />
          </label>
          <label className="form-field">Categoría (opcional)
            <input
              value={createForm.category}
              onChange={(e) => setCreateForm((f) => ({ ...f, category: e.target.value }))}
            />
          </label>
          <label className="form-field">Resumen (opcional)
            <input
              value={createForm.summary}
              onChange={(e) => setCreateForm((f) => ({ ...f, summary: e.target.value }))}
            />
          </label>
          <label className="form-field">Descripción (opcional)
            <textarea
              value={createForm.description}
              onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
              rows={4}
            />
          </label>
          <label className="form-field">Precio referencial (opcional)
            <input
              value={createForm.price_label}
              onChange={(e) => setCreateForm((f) => ({ ...f, price_label: e.target.value }))}
            />
          </label>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", padding: "4px 0" }}>
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={createForm.active}
                onChange={(e) => setCreateForm((f) => ({ ...f, active: e.target.checked }))}
              />
              <span className="toggle-track"><span className="toggle-thumb" /></span>
              <span style={{ fontSize: "0.85rem", color: createForm.active ? "var(--success)" : "var(--muted)" }}>
                {createForm.active ? "Activo" : "Inactivo"}
              </span>
            </label>
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={createForm.is_public}
                onChange={(e) => setCreateForm((f) => ({ ...f, is_public: e.target.checked }))}
              />
              <span className="toggle-track"><span className="toggle-thumb" /></span>
              <span style={{ fontSize: "0.85rem", color: createForm.is_public ? "var(--primary)" : "var(--muted)" }}>
                {createForm.is_public ? "Público en /servicios" : "Solo interno"}
              </span>
            </label>
          </div>
          <div className="form-actions">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button loading={createSaving} disabled={!createForm.title} onClick={handleCreateService}>Crear servicio</Button>
          </div>
        </div>
      </Modal>

      {/* ── REQUEST MODAL ── */}
      <Modal isOpen={!!requestService} title={`Solicitar: ${requestService?.title ?? ""}`} onClose={() => setRequestService(null)}>
        <div className="entity-form">
          <div style={{ padding: "12px 16px", borderRadius: 10, background: "rgba(16,185,129,0.07)", border: "1px solid rgba(16,185,129,0.2)", fontSize: "0.82rem", color: "var(--muted)", marginBottom: 4 }}>
            <strong style={{ color: "var(--security)" }}>
              {requestService?.category}
            </strong>
            <p style={{ margin: "4px 0 0" }}>{requestService?.summary}</p>
          </div>
          <label className="form-field">Nombre completo *
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label className="form-field">Correo de contacto *
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              required
            />
          </label>
          <label className="form-field">Mensaje (opcional)
            <textarea
              value={form.message}
              onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
              rows={4}
            />
          </label>
          <button
            className="button button-primary"
            type="button"
            onClick={handleRequest}
            disabled={sending || !form.name || !form.email}
            style={{ gap: 6 }}
          >
            {sending ? "Enviando..." : "Enviar solicitud"}
          </button>
        </div>
      </Modal>
    </section>
  );
}

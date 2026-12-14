"use client";

import { useQuery } from "@tanstack/react-query";
import { FileText, MessageCircleQuestion, Package, Server } from "lucide-react";
import Link from "next/link";

import { Goal } from "@/components/dashboard/inicio/goal";
import { Breakdown, PersonalChart, QueryNotice } from "@/components/dashboard/inicio/personal-chart";
import { PortalAccess } from "@/components/dashboard/inicio/personal-portal";
import { ProyectoResumen } from "@/components/portal/proyecto-resumen";
import { fecha, hace } from "@/components/portal/etiquetas";
import s from "@/components/portal/portal.module.css";
import { getDevices, getProjectDocs, getProjects, getSupportTickets, type AuthUser } from "@/lib/api";
import { QK } from "@/lib/query-keys";

const CLOSED = new Set(["closed", "resolved", "completed", "cancelled", "canceled"]);
const PROJECTS = "/portal/projects";
const TICKETS = "/portal/tickets";
const DOCUMENTS = "/portal/documents";
const INVENTORY = "/portal/inventory";
const SERVICES = "/portal/services";

function saludo(): string {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Lima" }));
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

function hoy(): string {
  return new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" });
}

export function PortalShell() {
  return (
    <PortalAccess path="/portal">
      {(user, visible) => <ClientSummary user={user} visible={visible} />}
    </PortalAccess>
  );
}

function ClientSummary({ user, visible }: { user: AuthUser; visible: string[] }) {
  const showProjects = visible.includes(PROJECTS);
  const showTickets = visible.includes(TICKETS);
  const showDocs = visible.includes(DOCUMENTS);
  const showInventory = visible.includes(INVENTORY);
  const showServices = visible.includes(SERVICES);
  const projects = useQuery({
    queryKey: [...QK.projects(), "client", user.id],
    queryFn: getProjects,
    enabled: showProjects, gcTime: 0, retry: false,
  });
  const tickets = useQuery({
    queryKey: [...QK.tickets(), "client", user.id],
    queryFn: () => getSupportTickets(),
    enabled: showTickets, gcTime: 0, retry: false,
  });
  const documents = useQuery({
    queryKey: [...QK.projectDocs(), "client", user.id],
    queryFn: () => getProjectDocs({ visibility: "client", status: "active" }),
    enabled: showDocs, gcTime: 0, retry: false,
  });
  const devices = useQuery({
    queryKey: [...QK.devices(), "client", user.id],
    queryFn: () => getDevices({}),
    enabled: showInventory, gcTime: 0, retry: false,
  });

  const name = (user.name || user.full_name || "").split(" ")[0];
  const visibleProjects = showProjects && projects.isSuccess ? projects.data : undefined;
  const active = visibleProjects?.filter(project => !CLOSED.has(project.status.toLowerCase()));
  const names = new Map(visibleProjects?.map(project => [project.id, project.name]));
  const open = showTickets && tickets.isSuccess
    ? tickets.data.filter(ticket => !CLOSED.has(ticket.status)) : undefined;
  const waiting = open?.filter(ticket => ticket.status === "pending");
  const currentDocs = showDocs && documents.isSuccess
    ? documents.data.filter(doc => doc.enabled && !doc.expired && doc.visibility === "client" && doc.status === "active")
    : undefined;
  const toReview = currentDocs?.filter(doc => !doc.client_decision);
  const hasPending = Boolean(waiting?.length || toReview?.length);
  const allRead = (!showTickets || tickets.isSuccess) && (!showDocs || documents.isSuccess);
  const hasChart = showProjects || showTickets || showDocs;
  const hasAside = showTickets || showDocs || showInventory || showServices;

  return (
    <section className="page-stack">
      <header className={s.saludo}>
        <h2 className="[overflow-wrap:anywhere]">{saludo()}{name ? `, ${name}` : ""}</h2>
        <p>{hoy()}</p>
      </header>
      {hasChart && (
        <PersonalChart title="Resumen de tu cuenta">
          {showProjects && (visibleProjects && active ? (
            <Breakdown label="Proyectos" href={PROJECTS} empty="Todavía no tienes proyectos." groups={[
              { label: "En curso", count: active.length, tone: "primary" },
              { label: "Terminados", count: visibleProjects.length - active.length, tone: "muted" },
            ]} />
          ) : <QueryNotice name="el listado de proyectos" query={projects} />)}
          {showTickets && (open && waiting ? (
            <Breakdown label="Tickets abiertos" href={TICKETS} empty="No tienes tickets abiertos." groups={[
              { label: "Por responder", count: waiting.length, tone: "warning" },
              { label: "En atención", count: open.length - waiting.length, tone: "primary" },
            ]} />
          ) : <QueryNotice name="el listado de tickets" query={tickets} />)}
          {showDocs && (currentDocs && toReview ? (
            <Breakdown label="Entregables vigentes" href={DOCUMENTS} empty="No tienes entregables vigentes." groups={[
              { label: "Por revisar", count: toReview.length, tone: "warning" },
              { label: "Cambios pedidos", count: currentDocs.filter(doc => doc.client_decision === "changes_requested").length, tone: "muted" },
              { label: "Aprobados", count: currentDocs.filter(doc => doc.client_decision === "approved").length, tone: "success" },
            ]} />
          ) : <QueryNotice name="el listado de entregables" query={documents} />)}
        </PersonalChart>
      )}
      {showDocs && <Goal metric="client" label="Entregables por revisar" direction="max" value={toReview?.length} />}
      {!hasChart && !hasAside && <p className={s.alDia}>No hay secciones disponibles para resumir.</p>}

      <div className={active?.length && hasAside ? s.columnas : s.bloque}>
        {active && active.length > 0 && (
          <section className={s.bloque} aria-labelledby="tus-proyectos">
            <div className={s.bloqueTitulo}>
              <h3 id="tus-proyectos">Tus proyectos</h3>
              <Link href={PROJECTS}>Ver todos</Link>
            </div>
            {active.map(project => <ProyectoResumen key={project.id} proyecto={project} />)}
          </section>
        )}

        {hasAside && <div className={s.bloque}>
          {(showDocs || showTickets) && (hasPending || allRead) && (
            <section className={s.bloque} aria-labelledby="pendiente">
              <div className={s.bloqueTitulo}>
                <h3 id="pendiente">Pendiente de tu lado</h3>
              </div>
              {!hasPending ? <p className={s.alDia}>No tienes respuestas pendientes.</p> : (
                <ul className={s.pendientes}>
                  {waiting?.map(ticket => (
                    <li key={`ticket-${ticket.id}`}>
                      <Link className={s.pendiente} href={TICKETS}>
                        <MessageCircleQuestion size={18} aria-hidden="true" className="shrink-0 text-[var(--warning)]" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          Responder el ticket #{ticket.id} · {ticket.title}
                          <small>Esperando tu respuesta, {hace(ticket.updated_at)}</small>
                        </span>
                      </Link>
                    </li>
                  ))}
                  {toReview?.map(doc => {
                    const updatedOn = doc.updated_at || doc.created_at;
                    const metadata = [names.get(doc.project_id), updatedOn && fecha(updatedOn)].filter(Boolean).join(" · ");
                    return (
                      <li key={`document-${doc.id}`}>
                        <Link className={s.pendiente} href={DOCUMENTS}>
                          <FileText size={18} aria-hidden="true" className="shrink-0 text-[var(--warning)]" />
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            Revisar {doc.title}
                            {metadata && <small>{metadata}</small>}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {showInventory && <QueryNotice name="el inventario" query={devices} />}
          {(showInventory || showServices) && (
            <div className={s.accesos}>
              {showInventory && (
                <Link className={s.acceso} href={INVENTORY}>
                  <Server size={16} aria-hidden="true" /> Equipos activos
                  {devices.isSuccess && <strong>{devices.data.filter(device => device.status === "active").length}</strong>}
                </Link>
              )}
              {showServices && (
                <Link className={s.acceso} href={SERVICES}>
                  <Package size={16} aria-hidden="true" /> Solicitar un servicio
                </Link>
              )}
            </div>
          )}
        </div>}
      </div>
    </section>
  );
}

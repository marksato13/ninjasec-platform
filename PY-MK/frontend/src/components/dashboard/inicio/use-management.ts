import { useQuery } from "@tanstack/react-query";

import {
  getAlerts, getAreas, getAuditLogs, getClients, getCollaborators, getDeployments,
  getLeads, getMisLineas, getProjects, getRisks, getSecurityReviews, getServiceRequests,
  getServices, getSupportTickets, getWorkWindows,
} from "@/lib/api";
import { capsulaActiva } from "@/lib/capsulas";
import { clientInMode, isOpenTicket, lineInMode, ticketInMode } from "@/lib/dashboard-filters";
import { mapaDeAreas, proyectoEnModo } from "@/lib/lineas";
import type { Modo } from "@/lib/modo";
import { QK } from "@/lib/query-keys";

import { type Access, type Source, type View, derive, isHighRisk, isOpenReview } from "./gestion";

function useSource<T>(viewer: number, enabled: boolean, key: readonly unknown[], queryFn: () => Promise<T>): Source<T> {
  const query = useQuery({
    queryKey: [...key, "inicio", viewer],
    queryFn: () => queryFn(),
    enabled,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  // TanStack puede devolver datos de caché incluso con enabled=false.
  if (!enabled) return null;
  return { data: query.isSuccess ? query.data : undefined, error: query.isError };
}

export function useManagement(viewer: number, access: Access, view: View, mode: Modo) {
  const sales = view === "direction" || view === "sales";
  const operations = view !== "sales";
  const dev = operations && view !== "sec" && access.views.includes("dev");
  const sec = operations && view !== "dev" && access.views.includes("sec");
  const scope = view === "dev" || view === "sec" ? view : mode;
  const setup = view === "direction" && mode === "todo" && access.settings && access.services &&
    access.collaborators && access.clients && access.projects;
  const tickets = operations && access.tickets;
  const clients = sales && access.clients;
  const projects = operations && access.projects;
  const needsClassification = scope !== "todo" && (tickets || clients);
  const byLine = scope !== "todo" && ((sales && (access.services || access.leads)) || tickets);

  const lines = useSource(viewer, byLine, QK.misLineas(), getMisLineas);
  const requests = useSource(viewer, sales && access.services, QK.serviceRequests(), getServiceRequests);
  const leads = useSource(viewer, sales && access.leads, QK.leads(), getLeads);
  const allClients = useSource(viewer, clients || (needsClassification && access.clients), QK.clients(), getClients);
  const allProjects = useSource(viewer, projects || (needsClassification && access.projects), QK.projects(), getProjects);
  const areas = useSource(viewer, setup || (!!allProjects && (scope !== "todo" || sec || dev)), QK.areas(), getAreas);
  const allTickets = useSource(viewer, tickets, QK.tickets(), getSupportTickets);
  const deployments = useSource(viewer, dev && access.deployments, QK.deployments({}), getDeployments);
  const reviews = useSource(viewer, sec && access.reviews, QK.reviews(), getSecurityReviews);
  const risks = useSource(viewer, sec && access.risks, QK.risks(), getRisks);
  const windows = useSource(viewer, sec && projects && access.windows, QK.workWindows(), getWorkWindows);
  const services = useSource(viewer, setup, QK.services(), getServices);
  const collaborators = useSource(viewer, setup, QK.collaborators(), getCollaborators);
  const audit = useSource(viewer, view === "direction" && mode === "todo" && access.audit, QK.auditLogs(8), () => getAuditLogs(8));
  const alerts = useSource(viewer, sec && capsulaActiva("telemetria") && access.integrations &&
    access.tickets && access.reviews, QK.alerts(), getAlerts);

  const areaMap = mapaDeAreas(areas?.data);
  const inScope = lineInMode(lines?.data, scope);
  const clientMatches = clientInMode(allClients?.data, allProjects?.data, areaMap, scope);
  const dependencies = needsClassification ? [allProjects, areas, allClients] : [];
  const filterProjects = (line: Modo) => derive(projects ? allProjects : null,
    (list) => list.filter((p) => proyectoEnModo(p, areaMap, line)), line === "todo" ? null : areas);
  const securityProjects = sec ? filterProjects("sec") : null;
  const securityIds = new Set(securityProjects?.data?.map((project) => project.id));
  const securityWindows = derive(windows,
    (list) => list.filter((w) => w.status === "requested" && securityIds.has(w.project_id)), securityProjects);
  const limitation = needsClassification && (!access.projects || !access.clients)
    ? access.projects ? "La línea de los clientes se estima solo por sus proyectos."
      : access.clients ? "La línea de los clientes se estima solo por sus servicios."
      : "Los tickets sin línea se incluyen en ambas vistas."
    : null;

  return {
    scope, limitation,
    salesLinks: sales ? access.salesLinks : [],
    requests: derive(requests, (list) => list.filter((s) => inScope(s.line_id)), lines),
    leads: derive(leads, (list) => list.filter((l) => inScope(l.line_id)), lines),
    clients: derive(clients ? allClients : null, (list) => list.filter((c) => clientMatches(c.id)), ...dependencies),
    projects: filterProjects(scope),
    tickets: derive(allTickets, (list) => list.filter((t) => isOpenTicket(t) && ticketInMode(t, inScope, clientMatches)),
      lines, ...dependencies),
    sec: sec ? {
      projects: securityProjects,
      reviews: derive(reviews, (list) => list.filter(isOpenReview)),
      risks: derive(risks, (list) => list.filter(isHighRisk).sort((a, b) => (b.residual_score ?? b.inherent_score) - (a.residual_score ?? a.inherent_score))),
      windows: securityWindows,
      inventory: access.inventory,
    } : null,
    dev: dev ? {
      projects: filterProjects("dev"),
      deployments: derive(deployments, (list) => list.deployments),
    } : null,
    setup: setup ? { areas, services, collaborators, clients: allClients, projects: allProjects } : null,
    alerts, audit,
  };
}

export type Management = ReturnType<typeof useManagement>;

"use client";

/** Gráficos del inicio. Solo cuentan filas que ya cargó el panel; nada se rellena. */
import { GraficoBarras, type Dato } from "@/components/ui/grafico-barras";
import type { LeadItem, ProjectItem, SupportTicketItem } from "@/lib/api";
import { getSeverityLabel } from "@/lib/labels";

type Fuente<T> = { data?: T[]; isLoading: boolean; isError: boolean };

const PRIORIDADES = ["critical", "high", "medium", "low"];
const ESTADOS: [string, string][] = [["planning", "Planificación"], ["active", "En curso"], ["paused", "En pausa"], ["completed", "Entregados"]];
const SEMANAS = 12;

function aviso(fuente: Fuente<unknown>, datos: Dato[], vacio: string): string | undefined {
  if (fuente.isError) return "No se pudo cargar.";
  if (fuente.isLoading || !fuente.data) return "Cargando…";
  return datos.some((d) => d.valor > 0) ? undefined : vacio;
}

function leadsPorSemana(leads: LeadItem[], ahora: Date): Dato[] {
  const lunes = new Date(ahora);
  lunes.setHours(0, 0, 0, 0);
  lunes.setDate(lunes.getDate() - ((lunes.getDay() + 6) % 7));
  return Array.from({ length: SEMANAS }, (_, i) => {
    const desde = new Date(lunes);
    desde.setDate(desde.getDate() - 7 * (SEMANAS - 1 - i));
    const hasta = new Date(desde);
    hasta.setDate(hasta.getDate() + 7);
    const valor = leads.filter((l) => {
      const t = l.created_at ? new Date(l.created_at).getTime() : NaN;
      return t >= desde.getTime() && t < hasta.getTime();
    }).length;
    return { nombre: desde.toLocaleDateString("es-PE", { day: "numeric", month: "short" }), valor };
  });
}

export default function Panorama({ leads, proyectos, tickets, conProyectos }: {
  leads: Fuente<LeadItem>;
  proyectos: Fuente<ProjectItem>;
  /** Ya filtrados a abiertos. */
  tickets: Fuente<SupportTicketItem>;
  conProyectos: boolean;
}) {
  const dTickets = PRIORIDADES.map((p) => ({ nombre: getSeverityLabel(p), valor: (tickets.data ?? []).filter((t) => t.priority === p).length }));
  const dProyectos = ESTADOS.map(([clave, nombre]) => ({ nombre, valor: (proyectos.data ?? []).filter((p) => p.status === clave).length }));
  const dLeads = leadsPorSemana(leads.data ?? [], new Date());
  return (
    <section aria-label="Panorama en gráficos" className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
      <GraficoBarras forma="columnas" titulo="Leads por semana" descripcion={`Últimas ${SEMANAS} semanas, desde cada lunes`} unidad="Leads" datos={dLeads} aviso={aviso(leads, dLeads, "Ningún lead en las últimas 12 semanas.")} />
      <GraficoBarras forma="filas" titulo="Tickets abiertos por prioridad" descripcion="Sin los resueltos ni los cerrados" unidad="Tickets" datos={dTickets} aviso={aviso(tickets, dTickets, "No hay tickets abiertos.")} />
      {conProyectos ? (
        <GraficoBarras forma="filas" titulo="Proyectos por estado" descripcion="De las líneas que estás viendo" unidad="Proyectos" datos={dProyectos} aviso={aviso(proyectos, dProyectos, "Aún no hay proyectos.")} />
      ) : null}
    </section>
  );
}

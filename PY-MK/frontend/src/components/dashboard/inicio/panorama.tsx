import { useId, useState } from "react";
import { ChartColumn, ChevronDown, FolderKanban, Rocket, ShieldCheck, Target, Ticket, type LucideIcon } from "lucide-react";

import type { LeadItem } from "@/lib/api";
import { utcMillis } from "@/lib/dashboard-filters";

import { monday, shortDate, todayInLima, type Source, type View } from "./gestion";
import type { Management } from "./use-management";
import styles from "./inicio.module.css";

type Tone = "primary" | "success" | "warning" | "danger" | "violeta" | "muted";
type Bar = { label: string; value: number; tone: Tone };
type Group = [key: string, label: string, tone: Tone];

function counts(values: string[], groups: Group[]) {
  const totals = new Map<string, number>();
  for (const value of values) totals.set(value, (totals.get(value) ?? 0) + 1);
  const bars = groups.map(([key, label, tone]) => ({ label, tone, value: totals.get(key) ?? 0 }));
  const other = values.length - bars.reduce((sum, b) => sum + b.value, 0);
  if (other) bars.push({ label: "Otros", value: other, tone: "muted" });
  return bars;
}

export function weeklyLeads(leads: LeadItem[], today: number): Bar[] {
  const start = monday(today) - 11 * 7;
  const weeks = Array.from({ length: 12 }, (_, i): Bar => ({
    label: shortDate(start + 7 * i), value: 0, tone: i === 11 ? "violeta" : "primary",
  }));
  for (const lead of leads) {
    if (!lead.created_at) continue;
    const date = new Date(utcMillis(lead.created_at));
    if (!Number.isFinite(date.getTime())) continue;
    const day = todayInLima(date);
    if (day >= start && day <= today) weeks[Math.floor((day - start) / 7)].value++;
  }
  return weeks;
}

type ChartProps<T> = {
  title: string;
  note: string;
  icon: LucideIcon;
  source: Source<T[]>;
  bars: (rows: T[]) => Bar[];
  empty: string;
  columns?: boolean;
};

function Chart<T>({ title, note, icon: Icon, source, bars, empty, columns }: ChartProps<T>) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  if (!source) return null;
  const values = source.data ? bars(source.data) : [];
  const max = Math.max(0, ...values.map((v) => v.value));
  const message = source.error ? "No se pudo cargar." : !source.data ? "Cargando…" : !max ? empty : null;

  return (
    <article className={styles.chart}>
      <h2 className={styles.cardTitle}><Icon size={17} aria-hidden="true" />{title}</h2>
      <p className={styles.chartNote}>{note}</p>
      {message ? <p className={styles.empty} role="status">{message}</p> : (
        <>
          <div className={columns ? styles.plot : styles.bars} role="img"
            aria-label={values.map((b) => `${b.label}, ${b.value}`).join(". ")}>
            {values.map(({ value, label, tone }) => (
              <div key={label} className={styles.bar} title={`${label}, ${value}`}>
                <span>{label}</span>
                <span className={styles.track}>
                  <span style={{ [columns ? "height" : "width"]: `${100 * value / max}%`, background: `var(--${tone})` }} />
                </span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <button type="button" className={styles.showData} aria-expanded={expanded} aria-controls={id}
            onClick={() => setExpanded(!expanded)}>
            {expanded ? "Ocultar datos" : "Ver datos"}<span className="sr-only"> de {title}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
          <table hidden={!expanded} id={id} className={styles.data}>
            <caption className="sr-only">{title}</caption>
            <thead><tr><th scope="col">{columns ? "Semana del" : "Grupo"}</th><th scope="col">Cantidad</th></tr></thead>
            <tbody>
              {values.map((bar) => <tr key={bar.label}><th scope="row">{bar.label}</th><td>{bar.value}</td></tr>)}
            </tbody>
          </table>
        </>
      )}
    </article>
  );
}

export function Panorama({ board, view, today }: { board: Management; view: View; today: number }) {
  const { leads, projects, tickets, sec, dev } = board;
  return (
    <section aria-label="Panorama en gráficos" className={styles.charts}>
      <Chart source={leads} title="Leads por semana" note="Últimas 12 semanas, desde cada lunes" icon={ChartColumn}
        bars={(rows) => weeklyLeads(rows, today)} columns empty="Sin registros con fecha en estas semanas." />
      {view === "sales" ? (
        <Chart source={leads} title="Etapas comerciales" note="Desde el primer contacto hasta el cierre" icon={Target}
          empty="Todavía no hay leads." bars={(rows) => counts(rows.map((l) => l.status), [
            ["NEW", "Nuevos", "primary"], ["CONTACTED", "Contactados", "violeta"], ["QUALIFIED", "Calificados", "primary"],
            ["PROPOSAL", "Propuesta", "warning"], ["CLOSED_WON", "Ganados", "success"], ["CLOSED_LOST", "Perdidos", "muted"],
          ])} />
      ) : null}
      <Chart source={tickets} title="Tickets abiertos por prioridad" note="Pendientes de resolución" icon={Ticket}
        empty="No hay tickets abiertos." bars={(rows) => counts(rows.map((t) => t.priority), [
          ["critical", "Crítica", "danger"], ["high", "Alta", "warning"], ["medium", "Media", "primary"], ["low", "Baja", "muted"],
        ])} />
      <Chart source={projects} title="Proyectos por estado" note="Incluye los proyectos entregados" icon={FolderKanban}
        empty="Aún no hay proyectos." bars={(rows) => counts(rows.map((p) => p.status), [
          ["planning", "Planificación", "violeta"], ["active", "En curso", "primary"], ["paused", "En pausa", "warning"],
          ["completed", "Entregados", "success"],
        ])} />
      {view === "dev" ? (
        <Chart source={dev?.deployments ?? null} title="Despliegues por resultado" note="Todos los entornos" icon={Rocket}
          empty="Sin despliegues registrados." bars={(rows) => counts(rows.map((d) => d.result), [
            ["ok", "Exitosos", "success"], ["fallido", "Fallidos", "danger"], ["revertido", "Revertidos", "warning"],
          ])} />
      ) : null}
      {view === "sec" ? (
        <Chart source={sec?.reviews ?? null} title="Revisiones abiertas" note="Pendientes de cierre" icon={ShieldCheck}
          empty="Sin revisiones abiertas." bars={(rows) => counts(rows.map((r) => r.status), [
            ["scheduled", "Programadas", "primary"], ["in_progress", "En curso", "warning"],
          ])} />
      ) : null}
    </section>
  );
}

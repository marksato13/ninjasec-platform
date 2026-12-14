"use client";

import Link from "next/link";
import { Building2, Layers, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconContainer } from "@/components/ui/icon-container";
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { DialogoElegir, DialogoPosible, DialogoSolucion } from "@/components/soluciones/dialogos";
import { getClients, getProjects, getSolutions, type Solucion } from "@/lib/api";
import { QK } from "@/lib/query-keys";

const ESTADO_PROYECTO: Record<string, string> = { planning: "planificación", active: "activo", paused: "en pausa", completed: "terminado" };
const ESTADO_LEAD: Record<string, string> = {
  NEW: "nuevo", CONTACTED: "contactado", QUALIFIED: "calificado", PROPOSAL: "con propuesta",
  CLOSED_WON: "ya es cliente", CLOSED_LOST: "no contrató", CLOSED: "cerrado",
};

type Dialogo = { tipo: "nueva" } | { tipo: "editar" | "elegir" | "posible"; s: Solucion } | null;

function TarjetaSolucion({ s, abrir }: { s: Solucion; abrir: (d: Dialogo) => void }) {
  return (
    <article className="card">
      <div className="card-header flex-wrap">
        <IconContainer icon={Layers} />
        <div className="min-w-0 flex-1">
          <h3 className="break-words">{s.name}{s.is_active ? "" : " (ya no se ofrece)"}</h3>
          {s.description ? <p className="muted-small break-words">{s.description}</p> : null}
        </div>
        <button className="button button-ghost" type="button" aria-label={`Editar ${s.name}`} onClick={() => abrir({ tipo: "editar", s })}>Editar</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="min-w-0">
          <h4>Proyectos ({s.projects.length})</h4>
          <ul className="m-0 grid list-none gap-1 p-0">
            {s.projects.map((p) => (
              <li key={p.id} className="min-w-0 break-words">
                <Link className="underline" href={`/dashboard/projects/${p.id}`}>{p.name}</Link>
                <span className="muted-small"> {p.client_name ?? "Sin cliente"}, {ESTADO_PROYECTO[p.status] ?? p.status}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="min-w-0">
          <h4>Posibles clientes ({s.prospects.length})</h4>
          <ul className="m-0 grid list-none gap-1 p-0">
            {s.prospects.map((l) => (
              <li key={l.id} className="min-w-0 break-words">
                {l.company_name ?? l.contact_name}
                <span className="muted-small"> {l.company_name ? `${l.contact_name}, ` : ""}{ESTADO_LEAD[l.status] ?? l.status}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="card-actions">
        <button className="button button-secondary" type="button" aria-label={`Relacionar con ${s.name}`} onClick={() => abrir({ tipo: "elegir", s })}>Relacionar</button>
        <button className="button button-secondary" type="button" onClick={() => abrir({ tipo: "posible", s })}>Registrar posible cliente</button>
      </div>
    </article>
  );
}

function PorEmpresa({ soluciones }: { soluciones: Solucion[] }) {
  const proyectos = useQuery({ queryKey: QK.projects(), queryFn: getProjects });
  const clientes = useQuery({ queryKey: QK.clients(), queryFn: getClients });
  if (proyectos.isError || clientes.isError) return <p role="alert">No se pudieron cargar las empresas.</p>;
  if (!proyectos.data || !clientes.data) return <Skeleton label="Cargando soluciones" />;
  const todos = proyectos.data;
  const grupos = [
    ...clientes.data.map((c) => ({ id: c.id as number | null, nombre: c.company_name })),
    { id: null, nombre: "Sin cliente" },
  ].map((g) => ({ ...g, ps: todos.filter((p) => (p.client_id ?? null) === g.id) })).filter((g) => g.ps.length);
  const de = (id: number) => soluciones.filter((s) => s.projects.some((p) => p.id === id)).map((s) => s.name).join(", ");
  if (!grupos.length) return <p className="muted-small">Todavía no hay proyectos.</p>;
  return (
    <div className="grid gap-4">
      {grupos.map((g) => (
        <article className="panel" key={g.id ?? "sin"}>
          <div className="panel-head flex-wrap">
            <h3 className="inline-meta"><Building2 size={16} aria-hidden="true" />{g.nombre}</h3>
            <span className="muted-small">Proyectos: {g.ps.length}</span>
          </div>
          <ul className="m-0 grid list-none gap-1 p-0">
            {g.ps.map((p) => (
              <li key={p.id} className="min-w-0 break-words">
                <Link className="underline" href={`/dashboard/projects/${p.id}`}>{p.name}</Link>
                <span className="muted-small"> {ESTADO_PROYECTO[p.status] ?? p.status}{de(p.id) ? `, ${de(p.id)}` : ""}</span>
              </li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

export default function SolucionesPage() {
  const q = useQuery({ queryKey: QK.solutions(), queryFn: getSolutions });
  const [vista, setVista] = useState<"solucion" | "empresa">("solucion");
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const cerrar = () => setDialogo(null);
  return (
    <section className="page-stack">
      <div className="section-heading">
        <div className="min-w-0">
          <h2>Soluciones</h2>
          <p className="muted-small">Agrupa los proyectos parecidos y a quién más le pueden servir.</p>
        </div>
        <Button onClick={() => setDialogo({ tipo: "nueva" })}><Plus size={18} aria-hidden="true" />Nueva solución</Button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Agrupar proyectos">
        {([["solucion", "Por solución"], ["empresa", "Por empresa"]] as const).map(([v, t]) => (
          <button key={v} className={`button ${vista === v ? "button-primary" : "button-ghost"}`} type="button" aria-pressed={vista === v} onClick={() => setVista(v)}>{t}</button>
        ))}
      </div>
      {q.isError ? <p role="alert">No se pudieron cargar las soluciones.</p> : !q.data ? <Skeleton label="Cargando soluciones" />
        : vista === "empresa" ? <PorEmpresa soluciones={q.data} />
        : q.data.length ? q.data.map((s) => <TarjetaSolucion key={s.id} s={s} abrir={setDialogo} />)
        : <EmptyState icon={Layers} title="Aún no hay soluciones" description="Crea una solución para relacionar los proyectos que atienden una misma necesidad." action={{ label: "Nueva solución", onClick: () => setDialogo({ tipo: "nueva" }) }} />}
      {dialogo?.tipo === "nueva" ? <DialogoSolucion onClose={cerrar} /> : null}
      {dialogo?.tipo === "editar" ? <DialogoSolucion solucion={dialogo.s} onClose={cerrar} /> : null}
      {dialogo?.tipo === "elegir" ? <DialogoElegir solucion={dialogo.s} onClose={cerrar} /> : null}
      {dialogo?.tipo === "posible" ? <DialogoPosible solucion={dialogo.s} onClose={cerrar} /> : null}
    </section>
  );
}

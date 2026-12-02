"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

import { HitosDePago } from "@/components/tracking/hitos-de-pago";
import { SeguimientoVista } from "@/components/tracking/seguimiento-vista";

/** Lo que ve el especialista: lo mismo que el cliente, más el centro de mando para alimentarlo. */
export default function CentroDelProyectoPage() {
  const params = useParams();
  const id = Number(params?.projectId);

  if (!Number.isFinite(id) || id <= 0) return <div className="state-panel">Proyecto no válido.</div>;

  return (
    <section className="page-stack [&_.input]:min-h-11 [&_.button]:min-h-11 [&_.button]:min-w-11
      [&_.button]:[transition:transform_120ms_ease-out] motion-reduce:[&_.button]:[transition:none]">
      <header className="section-heading !items-center !border-0 !bg-transparent !p-0 !shadow-none">
        <div><h2>Centro de mando</h2></div>
        <nav className="panel-actions" aria-label="Navegación del proyecto">
          <Link className="button button-ghost" href={`/dashboard/projects/${id}`}>Detalle del proyecto</Link>
          <Link className="button button-ghost" href="/dashboard/projects">Volver a proyectos</Link>
        </nav>
      </header>
      <SeguimientoVista proyectoId={id} modo="equipo" />
      <HitosDePago projectId={id} />
    </section>
  );
}

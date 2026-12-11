"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

import { usePortalUser } from "@/components/dashboard/portal-guard";
import { ProjectAlliances } from "@/components/tracking/project-alliances";
import { EquipoCertificado } from "@/components/formacion/equipo-certificado";
import { HitosDePago } from "@/components/tracking/hitos-de-pago";
import { SeguimientoVista } from "@/components/tracking/seguimiento-vista";
import { Evidencias } from "@/components/proyectos/evidencias";
import { ProjectWorkOrders } from "@/components/ordenes/project-work-orders";
import { Requisitos } from "@/components/requisitos/requisitos";
import { PruebasAceptacion } from "@/components/uat/pruebas-aceptacion";

import { ProjectTasks } from "./project-tasks";

/** Lo que ve el cliente: el recorrido de SU proyecto, quién trabaja y qué va pasando. */
export default function PortalProyectoPage() {
  const user = usePortalUser();
  const params = useParams();
  const id = Number(params?.projectId);

  if (!Number.isSafeInteger(id) || id <= 0) return <div className="state-panel">Proyecto no válido.</div>;

  if (user.role === "partner") return (
    <section className="page-stack">
      <div className="section-heading">
        <h2>Mi participación</h2>
        <Link className="button button-ghost" href="/portal/projects">Volver a mis proyectos</Link>
      </div>
      <ProjectAlliances key={id} projectId={id} team portalViewer={user} />
    </section>
  );

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div>
          <h2>Seguimiento de tu proyecto</h2>
        </div>
        <Link className="button button-ghost" href="/portal/projects">Volver a mis proyectos</Link>
      </div>
      <SeguimientoVista proyectoId={id} modo="cliente" />
      <ProjectTasks key={id} projectId={id} />
      <ProjectWorkOrders projectId={id} portal />
      <Requisitos projectId={id} modo="cliente" />
      <Evidencias projectId={id} modo="cliente" />
      <PruebasAceptacion projectId={id} modo="cliente" />
      <HitosDePago projectId={id} />
      <EquipoCertificado projectId={id} />
    </section>
  );
}

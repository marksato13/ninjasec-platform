"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { ProjectAlliances } from "@/components/tracking/project-alliances";
import { request } from "@/lib/api/client";
import { clearSession } from "@/lib/auth";

export default function AlliancePortal() {
  const [selected, setSelected] = useState<number | null>(null);
  const projects = useQuery({
    queryKey: ["contractual-alliance-projects"],
    queryFn: ({ signal }) => request<{ id: number; name: string }[]>("/alliances/projects", { signal, cache: "no-store" }),
    retry: false,
    refetchInterval: 15_000,
  });
  const visible = projects.isSuccess ? projects.data : [];
  const active = visible.find((project) => project.id === selected) ?? visible[0];

  return (
    <main className="page-stack mx-auto max-w-5xl p-6">
      <header className="section-heading">
        <h1>Mis alianzas</h1>
        <Link className="button button-ghost" href="/login" onClick={() => clearSession()}>Cerrar sesión</Link>
      </header>
      {projects.isPending && <p role="status">Cargando proyectos…</p>}
      {projects.isError && <p role="alert">No pudimos cargar tus proyectos. <Link href="/login">Ingresar</Link></p>}
      {projects.isSuccess && visible.length === 0 && <p>No tienes proyectos asignados.</p>}
      {active && (
        <>
          <label>Proyecto{" "}
            <select className="input" value={active.id} onChange={(event) => setSelected(Number(event.target.value))}>
              {visible.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>
          <ProjectAlliances key={active.id} projectId={active.id} team />
        </>
      )}
    </main>
  );
}

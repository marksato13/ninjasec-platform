"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { type AccesoModulos, getAccesosModulos, type ModuloPersona, setModulosApagados } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { formatDashboardModuleLabel } from "@/lib/role-utils";
import { QK } from "@/lib/query-keys";

const ROL: Record<string, string> = { admin: "Admin", collaborator: "Carnalito" };
const mensaje = (e: unknown) => (e instanceof Error ? e.message : undefined);

/** El super admin decide a qué módulos entra cada persona. Lo hace cumplir el servidor. */
export function ModulosPorPersona() {
  const q = useQuery({ queryKey: QK.moduleAccess(), queryFn: getAccesosModulos });
  return (
    <article className="panel">
      <div className="panel-head flex-wrap gap-2">
        <h3>A qué módulos entra cada persona</h3>
        <Link className="button button-ghost !min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" href="/dashboard/settings/accesos">
          Gestionar accesos con niveles
        </Link>
      </div>
      <p className="muted-small" style={{ margin: 0 }}>
        Al quitar un módulo, la persona deja de verlo y el servidor rechaza sus datos. En otras pantallas podrá elegir
        clientes, proyectos, servicios o personas por su nombre.
      </p>
      {q.isError ? <p className="form-error" role="alert">No se pudo cargar: {mensaje(q.error)}</p> : null}
      {q.isLoading ? <p className="muted-small" role="status">Cargando…</p> : null}
      {q.data && q.data.users.length === 0 ? <div className="empty-state">Todavía no hay admins ni carnalitos.</div> : null}
      <div className="mt-3 grid gap-2">
        {(q.data?.users ?? []).map((u) => (
          <Persona key={`${u.user_id}:${u.blocked.join(",")}`} persona={u} modulos={q.data?.modules ?? []} />
        ))}
      </div>
    </article>
  );
}

function Persona({ persona, modulos }: { persona: AccesoModulos; modulos: ModuloPersona[] }) {
  const qc = useQueryClient();
  const [apagados, setApagados] = useState(persona.blocked);
  const delRol = modulos.filter((m) => m.roles.includes(persona.role_code));
  // Los que no son de sus líneas no se encienden aquí: se le da la línea.
  const ajenos = delRol.filter((m) => persona.by_line.includes(m.code));
  const suyos = delRol.filter((m) => !persona.by_line.includes(m.code));
  const cambio = apagados.length !== persona.blocked.length || apagados.some((c) => !persona.blocked.includes(c));
  const fuera = suyos.filter((m) => persona.blocked.includes(m.code)).length;
  const guardar = useMutation({
    mutationFn: () => setModulosApagados(persona.user_id, apagados),
    onSuccess: () => {
      notifySuccess("Módulos guardados", persona.full_name);
      return qc.invalidateQueries({ queryKey: QK.moduleAccess() });
    },
    onError: (e) => notifyError("No se pudo guardar", mensaje(e)),
  });
  const alternar = (c: string) => setApagados((a) => (a.includes(c) ? a.filter((x) => x !== c) : [...a, c]));

  return (
    <details className="border-b border-[color:var(--border)] pb-2">
      <summary className="min-h-[32px] cursor-pointer py-1 [overflow-wrap:anywhere]">
        <strong>{persona.full_name}</strong>{" "}
        <span className="muted-small">
          {ROL[persona.role_code] ?? persona.role_code}
          {persona.is_active ? "" : ", desactivado"}, {fuera === 0 ? "entra a todos los de sus líneas" : `${fuera} sin acceso`}
        </span>
      </summary>
      <fieldset className="m-0 min-w-0 border-0 p-0" disabled={guardar.isPending}>
        <legend className="sr-only">Módulos de {persona.full_name}</legend>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {suyos.map((m) => (
            <label key={m.code} className="flex min-h-[32px] items-center gap-2">
              <input
                type="checkbox"
                style={{ width: "auto" }}
                checked={!apagados.includes(m.code)}
                aria-label={`${formatDashboardModuleLabel(m.code, m.label)} para ${persona.full_name}`}
                onChange={() => alternar(m.code)}
              />
              <span>{formatDashboardModuleLabel(m.code, m.label)}</span>
            </label>
          ))}
        </div>
        {ajenos.length > 0 ? (
          <p className="muted-small mt-2">No son de sus líneas: {ajenos.map((m) => formatDashboardModuleLabel(m.code, m.label)).join(", ")}.</p>
        ) : null}
        <button className="button button-primary button-sm mt-2" type="button" disabled={!cambio} onClick={() => guardar.mutate()}>
          {guardar.isPending ? "Guardando…" : "Guardar"}
        </button>
      </fieldset>
    </details>
  );
}

"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserMinus } from "lucide-react";

import { createProjectMember, deleteProjectMember, getProjectMembers, getUsers, type ProjectMemberItem } from "@/lib/api";
import { confirmDelete, notifyError, notifySuccess } from "@/lib/alerts";
import { getProject } from "@/lib/api/projects";
import { getStoredUser, isAdminRole } from "@/lib/auth";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { QK } from "@/lib/query-keys";

import { EquiposReutilizables } from "./equipos-reutilizables";

import { Iniciales } from "./tarjeta-proyecto";
import { availableUsers, memberLabel, refreshProjectTeam, TeamReadNotice } from "./project-team";
import styles from "./tarjeta-proyecto.module.css";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : undefined);

/** Quién trabaja en el proyecto. Asignar da acceso al proyecto, sea de la línea que sea. */
export function EquipoProyecto({ proyectoId, canManageTeam }: {
  proyectoId: number;
  canManageTeam?: boolean;
}) {
  const qc = useQueryClient();
  const campo = useId();
  const isAdmin = isAdminRole(getStoredUser()?.role ?? "");
  const { nivelDeRuta } = useMiAcceso();
  const access = nivelDeRuta(`/dashboard/projects/${proyectoId}`);
  const project = useQuery({
    queryKey: QK.project(proyectoId),
    queryFn: () => getProject(proyectoId),
    enabled: isAdmin && access === "write" && canManageTeam === undefined,
  });
  const canWrite = isAdmin && access === "write";
  const manageTeams = canWrite && (canManageTeam ?? (project.isSuccess && project.data.can_manage_team)) === true;
  const [persona, setPersona] = useState("");
  const [rol, setRol] = useState("");
  const equipo = useQuery({
    queryKey: QK.projectMembers(proyectoId), queryFn: () => getProjectMembers(proyectoId), enabled: manageTeams,
  });
  const usuarios = useQuery({ queryKey: QK.users(), queryFn: () => getUsers(), enabled: manageTeams });
  const refrescar = () => refreshProjectTeam(qc, proyectoId);
  const agregar = useMutation({
    mutationFn: () => createProjectMember({ project_id: proyectoId, user_id: Number(persona), role_in_project: rol.trim() || null }),
    onSuccess: async () => {
      setPersona("");
      setRol("");
      await refrescar();
      notifySuccess("Persona asignada");
    },
    onError: (e) => notifyError("No se pudo asignar", mensaje(e)),
  });
  const quitar = useMutation({
    mutationFn: (m: ProjectMemberItem) => deleteProjectMember(m.id),
    onSuccess: async () => {
      await refrescar();
      notifySuccess("Persona quitada del proyecto");
    },
    onError: (e) => notifyError("No se pudo quitar", mensaje(e)),
  });

  async function pedirQuitar(m: ProjectMemberItem) {
    const si = await confirmDelete({
      title: `¿Quitar a ${m.user_name || "esta persona"} del proyecto?`,
      text: "Dejará de ver el proyecto si no es de una de sus líneas. Puedes volver a asignarla.",
      confirmText: "Quitar",
    });
    if (si) quitar.mutate(m);
  }

  if (canWrite && canManageTeam === undefined && !project.isSuccess) {
    return <TeamReadNotice query={project} resource="el proyecto" />;
  }
  if (!manageTeams) return null;
  if (!equipo.isSuccess) return <TeamReadNotice query={equipo} />;
  const libres = usuarios.isSuccess ? availableUsers(usuarios.data, equipo.data) : [];
  const canAssign = !agregar.isPending && !quitar.isPending && libres.some((u) => String(u.id) === persona);
  return (
    <>
      {equipo.data.length === 0 ? <p className="muted-small">Todavía no hay nadie asignado.</p> : null}
      {equipo.data.length ? (
        <ul className={styles.lista}>
          {equipo.data.map((m) => (
            <li className={styles.persona} key={m.id}>
              <Iniciales persona={m} />
              <span className={styles.nombre}>{memberLabel(m)}<small>{m.role_in_project || "Sin rol indicado"}</small></span>
              <button
                type="button" className={`${styles.accion} ${styles.peligro}`} disabled={quitar.isPending || agregar.isPending}
                onClick={() => pedirQuitar(m)} title="Quitar" aria-label={`Quitar a ${memberLabel(m)}`}
              >
                <UserMinus size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {!usuarios.isSuccess ? <TeamReadNotice query={usuarios} resource="las personas" />
        : !libres.length ? <p className="muted-small">No hay más personas disponibles para asignar.</p>
        : <form className="entity-form" onSubmit={(ev) => { ev.preventDefault(); if (canAssign) agregar.mutate(); }}>
        <label htmlFor={`${campo}-p`}>Persona</label>
        <select id={`${campo}-p`} required value={persona} onChange={(ev) => setPersona(ev.target.value)}>
          <option value="">Elige a quién asignar</option>
          {libres.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <label htmlFor={`${campo}-r`}>Rol en el proyecto (opcional)</label>
        <input id={`${campo}-r`} value={rol} maxLength={80} onChange={(ev) => setRol(ev.target.value)} />
        <p className="muted-small">Quien asignes verá y podrá trabajar en este proyecto, aunque sea de otra línea.</p>
        <button className="button button-primary" type="submit" disabled={!canAssign}>
          {agregar.isPending ? "Asignando…" : "Asignar"}
        </button>
      </form>}
      {usuarios.isSuccess ? <EquiposReutilizables projectId={proyectoId} users={usuarios.data} onAssigned={refrescar} /> : null}
    </>
  );
}

"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  confirmProjectTeam,
  createProjectTeam,
  getProjectTeams,
  previewProjectTeam,
  type ProjectTeamConfirmation,
} from "@/lib/api/project-teams";
import type { DashboardUser } from "@/lib/api/users";
import { notifySuccess } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";

const MAX_MEMBERS = 100;
const statusLabels = {
  eligible: "Disponible",
  present: "Ya asignada",
  unavailable: "No disponible",
};

function message(error: Error) {
  return error instanceof ApiError && typeof error.message === "string" ? error.message : "Inténtalo nuevamente.";
}

function toggle(ids: number[], id: number) {
  return ids.includes(id) ? ids.filter((selected) => selected !== id) : [...ids, id];
}

type Props = {
  projectId: number;
  users: DashboardUser[] | undefined;
  onAssigned: () => Promise<void>;
};

export function EquiposReutilizables({ projectId, users, onAssigned }: Props) {
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);

  return (
    <section className="entity-form mt-4" aria-label="Equipos reutilizables">
      <div className="flex flex-wrap gap-2">
        <button className="button button-secondary" type="button" aria-expanded={adding}
          onClick={() => setAdding((open) => !open)}>Agregar equipo</button>
        <button className="button button-ghost" type="button" aria-expanded={creating}
          onClick={() => setCreating((open) => !open)}>Guardar equipo</button>
      </div>
      {adding ? <AgregarEquipo key={projectId} projectId={projectId} onAssigned={onAssigned} /> : null}
      {creating ? <GuardarEquipo users={users} /> : null}
    </section>
  );
}

function AgregarEquipo({ projectId, onAssigned }: Pick<Props, "projectId" | "onAssigned">) {
  const field = useId();
  const [teamId, setTeamId] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [attempt, setAttempt] = useState<ProjectTeamConfirmation>();
  const catalog = useQuery({ queryKey: QK.projectTeams(), queryFn: getProjectTeams });
  const preview = useMutation({
    mutationFn: (id: number) => previewProjectTeam(projectId, id),
  });
  const confirm = useMutation({
    mutationFn: (payload: ProjectTeamConfirmation) => confirmProjectTeam(projectId, payload),
    onSuccess: async ({ added_user_ids }) => {
      await onAssigned();
      preview.reset();
      setSelected([]);
      setAttempt(undefined);
      notifySuccess(added_user_ids.length === 1 ? "Persona asignada" : `${added_user_ids.length} personas asignadas`);
    },
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        preview.reset();
        setSelected([]);
        setAttempt(undefined);
      }
    },
  });

  function inspect() {
    confirm.reset();
    setSelected([]);
    setAttempt(undefined);
    preview.mutate(teamId);
  }

  function submit() {
    if (!preview.data || preview.data.historical_conflict || !selected.length || busy) return;
    const payload = attempt ?? {
      team_id: teamId,
      user_ids: selected,
      preview_token: preview.data.preview_token,
      request_id: crypto.randomUUID(),
    };
    setAttempt(payload);
    confirm.mutate(payload);
  }

  const busy = preview.isPending || confirm.isPending;
  const needsReview = confirm.error instanceof ApiError && (confirm.error.status === 409 || confirm.error.status === 404);
  const failedRequest = !!confirm.error && !needsReview;

  return (
    <div className="entity-form">
      <label htmlFor={field}>Equipo guardado</label>
      <select id={field} value={teamId} disabled={busy || catalog.isPending} onChange={(event) => {
        setTeamId(Number(event.target.value));
        preview.reset();
        confirm.reset();
        setSelected([]);
        setAttempt(undefined);
      }}>
        <option value={0}>Elige un equipo</option>
        {catalog.data?.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
      {catalog.isPending ? <p className="muted-small" role="status">Cargando equipos…</p> : null}
      {catalog.error ? <p className="form-error" role="alert">No se pudo cargar el catálogo. {message(catalog.error)}</p> : null}
      {catalog.data?.length === 0 ? <p className="muted-small">Todavía no hay equipos guardados.</p> : null}
      <button className="button button-ghost justify-self-start" type="button" disabled={!teamId || busy} onClick={inspect}>
        {preview.isPending ? "Cargando vista previa…" : needsReview ? "Revisar de nuevo" : "Revisar equipo"}
      </button>
      {preview.error ? <p className="form-error" role="alert">No se pudo revisar el equipo. {message(preview.error)}</p> : null}
      {confirm.error ? <p className="form-error" role="alert">
        {needsReview ? `${message(confirm.error)} Usa «Revisar de nuevo».` : "No se confirmó el resultado. Puedes reintentar el mismo envío."}
      </p> : null}
      {preview.data ? (
        <>
          {preview.data.historical_conflict ? <p className="form-error" role="alert">Hay asignaciones duplicadas que impiden agregar el equipo.</p> : null}
          {preview.data.members.length ? (
            <fieldset className="grid min-w-0 gap-1" disabled={busy || preview.data.historical_conflict}>
              <legend>Personas del equipo</legend>
              {preview.data.members.map((member) => (
                <label className="flex min-h-11 min-w-0 items-center gap-3 break-words" key={member.user_id}>
                  <input type="checkbox" className="!w-auto"
                    checked={selected.includes(member.user_id)}
                    disabled={member.status !== "eligible" || failedRequest}
                    onChange={() => {
                      setSelected((ids) => toggle(ids, member.user_id));
                      setAttempt(undefined);
                    }} />
                  <span>{member.name} <small className="muted-small">· {statusLabels[member.status]}</small></span>
                </label>
              ))}
            </fieldset>
          ) : <p className="muted-small">No hay personas visibles en este equipo.</p>}
          <button className="button button-primary" type="button"
            disabled={busy || !selected.length || preview.data.historical_conflict} onClick={submit}>
            {confirm.isPending ? "Asignando equipo…" : failedRequest ? "Reintentar confirmación" : `Confirmar asignación (${selected.length})`}
          </button>
        </>
      ) : null}
    </div>
  );
}

function GuardarEquipo({ users }: Pick<Props, "users">) {
  const field = useId();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const people = users?.filter((person) => person.is_active && person.role_code !== "client") ?? [];
  const selectedVisible = people.filter((person) => selected.includes(person.id)).map((person) => person.id);
  const canSave = name.trim().length > 0 && selectedVisible.length > 0;
  const save = useMutation({
    mutationFn: () => createProjectTeam(name.trim(), selectedVisible),
    onSuccess: async () => {
      setName("");
      setSelected([]);
      await qc.invalidateQueries({ queryKey: QK.projectTeams() });
      notifySuccess("Equipo guardado");
    },
  });

  return (
    <form className="entity-form" onSubmit={(event) => {
      event.preventDefault();
      if (canSave && !save.isPending) save.mutate();
    }}>
      <label htmlFor={field}>Nombre del equipo</label>
      <input id={field} required value={name} maxLength={120} disabled={save.isPending}
        onChange={(event) => setName(event.target.value)} />
      {people.length ? (
        <fieldset className="grid min-w-0 gap-1" disabled={save.isPending}>
          <legend>Personas para incluir</legend>
          {people.map((person) => (
            <label className="flex min-h-11 min-w-0 items-center gap-3 break-words" key={person.id}>
              <input type="checkbox" className="!w-auto" checked={selected.includes(person.id)}
                disabled={selectedVisible.length >= MAX_MEMBERS && !selected.includes(person.id)}
                onChange={() => setSelected((ids) => toggle(ids, person.id))} />
              <span>{person.full_name}</span>
            </label>
          ))}
        </fieldset>
      ) : <p className="muted-small">{users ? "No hay personas activas disponibles." : "Las personas aún no están disponibles."}</p>}
      {save.error ? <p className="form-error" role="alert">No se pudo guardar el equipo. {message(save.error)}</p> : null}
      <p className="muted-small">Guardar el equipo lo deja disponible para proyectos futuros.</p>
      <button className="button button-primary" type="submit" disabled={!canSave || save.isPending}>
        {save.isPending ? "Guardando…" : "Guardar equipo en el catálogo"}
      </button>
    </form>
  );
}

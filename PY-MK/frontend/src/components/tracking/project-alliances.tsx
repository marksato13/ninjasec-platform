"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getAllianceProject, saveAllianceData, type AllianceProject } from "@/lib/api/alliances";
import { getUsers } from "@/lib/api/users";
import { QK } from "@/lib/query-keys";
import { parseSettlementAmount } from "@/lib/settlement-amount";
import { ApiError } from "@/lib/session-expired";
import { type AuthUser, getStoredUser } from "@/lib/auth";
import { ProjectProfit } from "./project-profit";

import styles from "./project-alliances.module.css";

function ActionForm({ name, action, busy, children }: {
  name: string;
  action: (data: FormData, form: HTMLFormElement) => void;
  busy: boolean;
  children: ReactNode;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action(new FormData(event.currentTarget), event.currentTarget);
  }

  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <legend>{name}</legend>
        {children}
        <button className="button button-primary" type="submit">{name}</button>
      </fieldset>
    </form>
  );
}

function AssignmentField({ assignments }: { assignments: AllianceProject["assignments"] }) {
  return (
    <label>Asignación
      <select name="assignment" required defaultValue="">
        <option value="" disabled>Selecciona una asignación</option>
        {assignments.map((item) => <option key={item.id} value={item.id}>{item.partner_name} · #{item.id}</option>)}
      </select>
    </label>
  );
}

const currencyLabel = (minor: number, currency: string) =>
  new Intl.NumberFormat("es-PE", { style: "currency", currency }).format(minor / 100);

function AssignmentHistory({ project }: { project: AllianceProject }) {
  const filterId = useId();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const labels = new Map(project.assignments.map(({ id, partner_name }) => [id, `${partner_name} · #${id}`]));

  // Mantener el filtro al refrescar, salvo que la asignación haya dejado de estar disponible.
  if (selectedId !== null && !labels.has(selectedId)) setSelectedId(null);

  const matches = (item: { assignment_id: number }) => selectedId === null || item.assignment_id === selectedId;
  const deliveries = project.deliveries.filter((item) => (item.shared || labels.has(item.assignment_id)) && matches(item));
  const settlements = project.settlements.filter((item) => labels.has(item.assignment_id) && matches(item));

  return (
    <>
      {labels.size > 0 && (
        <div className={styles.historyFilter}>
          <label htmlFor={filterId}>Filtrar por asignación</label>
          <select id={filterId} value={selectedId ?? ""} aria-describedby={`${filterId}-summary`}
            onChange={(event) => setSelectedId(event.currentTarget.value ? Number(event.currentTarget.value) : null)}>
            <option value="">Todas las asignaciones</option>
            {Array.from(labels, ([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <span id={`${filterId}-summary`} role="status">
            {deliveries.length === 1 ? "1 entrega" : `${deliveries.length} entregas`} y{" "}
            {settlements.length === 1 ? "1 liquidación" : `${settlements.length} liquidaciones`}
          </span>
        </div>
      )}
      <h4>Entregas</h4>
      {deliveries.length === 0 ? (
        <p>{selectedId === null ? "Sin entregas vinculadas." : "Esta asignación no tiene entregas."}</p>
      ) : (
        <ul className={styles.rows}>
          {deliveries.map((item) => (
            <li key={item.id}>
              <div className={styles.entry}>
                <strong>{item.title}</strong>
                {labels.has(item.assignment_id) && <span>{labels.get(item.assignment_id)}</span>}
              </div>
              <span>{item.shared ? "Visible al cliente" : "Interna"}</span>
            </li>
          ))}
        </ul>
      )}
      <h4>Liquidaciones registradas</h4>
      {settlements.length === 0 ? (
        <p>{selectedId === null ? "Sin liquidaciones registradas." : "Esta asignación no tiene liquidaciones registradas."}</p>
      ) : (
        <ul className={styles.rows}>
          {settlements.map((item) => (
            <li key={item.id}>
              <div className={styles.entry}>
                <strong>{item.concept}</strong>
                <span>{labels.get(item.assignment_id)}</span>
              </div>
              <strong className={styles.money}>{currencyLabel(item.amount_minor, item.currency)}</strong>
            </li>
          ))}
        </ul>
      )}
      <h4>Asignaciones del proyecto</h4>
      {labels.size === 0 ? <p>Sin asignaciones.</p> : (
        <ul className={styles.rows}>
          {Array.from(labels, ([id, label]) => <li key={id}>{label}</li>)}
        </ul>
      )}
    </>
  );
}

export function ProjectAlliances({ projectId, team, portalViewer }: { projectId: number; team: boolean; portalViewer?: AuthUser }) {
  const headingId = useId();
  const amountErrorId = useId();
  const amountInput = useRef<HTMLInputElement>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const client = useQueryClient();
  const viewer = portalViewer ?? getStoredUser();
  const queryKey = QK.projectAlliances(projectId, team, viewer?.id);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getAllianceProject(projectId, signal),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    gcTime: 0,
    refetchInterval: 15_000,
  });
  const canManage = team && viewer?.role !== "partner" && !query.isError && query.data?.can_manage === true;
  const users = useQuery({ queryKey: QK.users(), queryFn: getUsers, enabled: canManage });
  const mutation = useMutation({
    mutationFn: ({ path, data }: { path: string; data: Record<string, string | number | boolean> }) =>
      saveAllianceData(path, data),
    onSuccess: async () => client.invalidateQueries({ queryKey }),
  });

  const path = `/alliances/projects/${projectId}`;
  const save = (url: string, data: Record<string, string | number | boolean>, form: HTMLFormElement) => {
    mutation.mutate({ path: url, data }, { onSuccess: () => form.reset() });
  };
  const project = query.isError ? undefined : query.data;
  if (portalViewer && query.error instanceof ApiError && [403, 404].includes(query.error.status)) {
    return <p className="state-panel" role="status">Este proyecto ya no está disponible.</p>;
  }

  if (!team && project && !project.deliveries.some((item) => item.shared)) return null;

  return (
    <section aria-labelledby={headingId} className={styles.panel}>
      <h3 id={headingId}>{team ? "Alianzas del proyecto" : "Entregas de aliados"}</h3>
      {query.isPending && <p role="status">Cargando entregas…</p>}
      {query.isError && (
        <p role="alert">No pudimos cargar las entregas.{" "}
          <button type="button" className="button button-ghost" onClick={() => void query.refetch()}>Reintentar</button>
        </p>
      )}
      {project && (
        <>
          {team ? (
            <AssignmentHistory key={projectId} project={project} />
          ) : (
            <ul className={styles.rows}>
              {project.deliveries.filter((item) => item.shared).map((item) => (
                <li key={item.id}><strong>{item.title}</strong></li>
              ))}
            </ul>
          )}
          {canManage && (
            <>
              <div className={styles.forms}>
                <ActionForm name="Registrar aliado" busy={mutation.isPending} action={(data, form) => {
                  save("/alliances/partners", { name: String(data.get("name")).trim() }, form);
                }}>
                  <label>Nombre del aliado<input name="name" required maxLength={120} /></label>
                </ActionForm>
                {project.partners.length > 0 && (
                  <ActionForm name="Asignar persona" busy={mutation.isPending} action={(data, form) => {
                    save(`${path}/assignments`, { partner_id: Number(data.get("partner")), user_id: Number(data.get("user")) }, form);
                  }}>
                    <label>Aliado
                      <select name="partner" required defaultValue="">
                        <option value="" disabled>Selecciona un aliado</option>
                        {project.partners.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    </label>
                    <label>Colaborador
                      <select name="user" required defaultValue="">
                        <option value="" disabled>Selecciona un colaborador</option>
                        {users.data?.filter((user) => user.is_active && ["collaborator", "partner"].includes(user.role_code))
                          .map((user) => <option key={user.id} value={user.id}>{user.full_name} · {user.email}</option>)}
                      </select>
                    </label>
                    {users.isPending && <p role="status">Cargando colaboradores…</p>}
                    {users.isError && <button type="button" className="button button-ghost" onClick={() => void users.refetch()}>Reintentar colaboradores</button>}
                  </ActionForm>
                )}
                {project.assignments.length > 0 && (
                  <>
                    <ActionForm name="Registrar entrega" busy={mutation.isPending} action={(data, form) => {
                      save(`${path}/deliveries`, { assignment_id: Number(data.get("assignment")), title: String(data.get("title")).trim(), shared: data.has("shared") }, form);
                    }}>
                      <AssignmentField assignments={project.assignments} />
                      <label>Título<input name="title" required maxLength={160} /></label>
                      <label className={styles.toggle}><input name="shared" type="checkbox" /> Visible al cliente</label>
                    </ActionForm>
                    <ActionForm name="Registrar liquidación" busy={mutation.isPending} action={(data, form) => {
                      const amount = parseSettlementAmount(String(data.get("amount") ?? ""));
                      if ("error" in amount) {
                        setAmountError(amount.error);
                        amountInput.current?.focus();
                        return;
                      }
                      setAmountError(null);
                      save(`${path}/settlements`, { assignment_id: Number(data.get("assignment")), concept: String(data.get("concept")).trim(), amount_minor: amount.amountMinor, currency: String(data.get("currency")) }, form);
                    }}>
                      <AssignmentField assignments={project.assignments} />
                      <label>Concepto<input name="concept" required maxLength={160} /></label>
                      <label>Moneda
                        <select name="currency" required><option value="PEN">PEN</option><option value="USD">USD</option></select>
                      </label>
                      <label>Importe
                        <input ref={amountInput} name="amount" inputMode="decimal" required placeholder="0,01"
                          aria-invalid={Boolean(amountError)} aria-describedby={amountError ? amountErrorId : undefined}
                          onInvalid={() => setAmountError("Ingresa el importe.")}
                          onChange={() => setAmountError(null)} />
                      </label>
                      {amountError && <p id={amountErrorId} role="alert" className="form-error">{amountError}</p>}
                    </ActionForm>
                  </>
                )}
              </div>
              <p role="status">{mutation.isPending ? "Guardando…" : mutation.isSuccess ? "Registro guardado." : ""}</p>
              {mutation.isError && <p role="alert">No se pudo guardar. {mutation.error.message}</p>}
            </>
          )}
          {team && viewer && (canManage || viewer.role === "partner") && (
            <ProjectProfit projectId={projectId} viewerId={viewer.id} manage={canManage} assignments={project.assignments} />
          )}
        </>
      )}
    </section>
  );
}

"use client";

import { useId, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { Modal } from "@/components/ui/modal";
import { notifyError, notifyWarning } from "@/lib/alerts";
import {
  getAvanceEquipo, getDetalleEquipo, getMiInscripcion, getMisInscripciones, marcarAvance, validarModulo,
  type AvanceModulo, type EstadoModulo, type FilaEquipo, type Inscripcion, type InscripcionDetalle,
} from "@/lib/api/study";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { studyProgressSchema } from "@/lib/validation";

import s from "./formacion.module.css";

const NUMBER = new Intl.NumberFormat("es");
const STATES = {
  pending: "Pendiente",
  in_progress: "En curso",
  completed: "Completado",
} satisfies Record<EstadoModulo, string>;
const STATE_OPTIONS = Object.entries(STATES);
const REVIEW_WARNING = "Cambiar la evidencia o las horas quita la validación y el módulo vuelve a revisión.";

type ProgressValues = z.infer<typeof studyProgressSchema>;
type ProgressUpdate = Parameters<typeof marcarAvance>[2];

function editableStatus(module: AvanceModulo): EstadoModulo {
  if (module.validated || module.status === "completed") return "completed";
  return module.status === "in_progress" ? "in_progress" : "pending";
}

function progressValues(module: AvanceModulo): ProgressValues {
  return {
    status: editableStatus(module),
    hours: module.hours_spent?.toString() ?? "",
    evidence: module.evidence_url ?? "",
    notes: module.notes ?? "",
  };
}

function mutationError(error: Error) {
  if (error instanceof ApiError && error.status === 422) {
    return "El servidor rechazó los datos. Revisa el estado, las horas, el enlace y las notas.";
  }
  return error.message;
}

function ProgressMessage({ message }: { message?: string }) {
  return <div aria-live="polite">{message ? <p className="form-error">{message}</p> : null}</div>;
}

function ProgressLoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className={s.actions}>
      <p className="form-error" role="alert">{message}</p>
      <button className="button button-secondary" type="button" onClick={retry}>Reintentar</button>
    </div>
  );
}

function ProgressSummary({ enrollment }: { enrollment: Inscripcion }) {
  return (
    <div className={s.progressSummary}>
      <div>
        <strong>{NUMBER.format(enrollment.percent)}&nbsp;%</strong>
        <span>{NUMBER.format(enrollment.hours_done)} de {NUMBER.format(enrollment.hours_total)}&nbsp;h</span>
      </div>
      <progress aria-label="Avance de la ruta" max={100} value={enrollment.percent} />
    </div>
  );
}

function ModuleProgressForm({ enrollmentId, module }: { enrollmentId: number; module: AvanceModulo }) {
  const id = useId();
  const client = useQueryClient();
  const [confirmation, setConfirmation] = useState<ProgressUpdate | null>(null);
  const [message, setMessage] = useState<string>();
  const saved = progressValues(module);
  const { control, register, handleSubmit, reset, setError, formState: { errors, dirtyFields } } = useForm<ProgressValues>({
    resolver: zodResolver(studyProgressSchema),
    mode: "onBlur",
    values: saved,
    resetOptions: { keepDirtyValues: true },
  });
  const detailKey = QK.studyMine(enrollmentId);
  const save = useMutation({
    scope: { id: `study-mine-${enrollmentId}` },
    mutationFn: (body: ProgressUpdate) => marcarAvance(enrollmentId, module.id, body),
    onSuccess: async (_enrollment, body) => {
      const [detail] = await Promise.allSettled([
        client.invalidateQueries({ queryKey: detailKey, exact: true, refetchType: "all" }, { throwOnError: true }),
        client.invalidateQueries({ queryKey: QK.studyMe(), exact: true }),
        client.invalidateQueries({ queryKey: QK.studyTeam(), exact: true }),
        client.invalidateQueries({ queryKey: QK.studyTeamDetail(enrollmentId), exact: true }),
        client.invalidateQueries({ queryKey: QK.miProgreso() }),
        client.invalidateQueries({ queryKey: QK.progresoEquipo() }),
      ]);
      const refreshed = detail.status === "fulfilled"
        ? client.getQueryData<InscripcionDetalle>(detailKey)?.modules.find((item) => item.id === module.id)
        : undefined;
      if (refreshed) reset(progressValues(refreshed));
      if (!refreshed) {
        const warning = "Se guardó el cambio. Vuelve a cargar el detalle para comprobar el estado.";
        setMessage(warning);
        notifyWarning("Avance guardado", warning);
      } else if (module.validated && refreshed.validated
        && (body.hours_spent !== undefined || body.evidence_url !== undefined)) {
        const warning = "Se guardó el cambio. El servidor mantuvo la validación.";
        setMessage(warning);
        notifyWarning("Validación sin cambios", warning);
      }
    },
    onError: (error) => {
      setMessage(mutationError(error));
      notifyError("No se pudo guardar el avance", mutationError(error));
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: detailKey });
      }
    },
  });

  function saveProgress(body: ProgressUpdate) {
    setConfirmation(null);
    setMessage(undefined);
    save.mutate(body);
  }

  function submit(values: ProgressValues) {
    if (save.isPending) return;
    const hours = values.hours === "" ? null : Number(values.hours);
    if (hours === null && module.hours_spent !== null) {
      setError("hours", { message: "Para dejar las horas en cero, escribe 0." }, { shouldFocus: true });
      return;
    }
    const evidence = values.evidence === saved.evidence ? saved.evidence : values.evidence.trim();
    const body: ProgressUpdate = { status: module.validated ? "completed" : values.status };
    if (dirtyFields.hours && hours !== null && hours !== module.hours_spent) body.hours_spent = hours;
    if (dirtyFields.evidence && evidence !== saved.evidence) body.evidence_url = evidence;
    if (dirtyFields.notes && values.notes !== saved.notes) body.notes = values.notes;
    if (module.validated && (body.hours_spent !== undefined || body.evidence_url !== undefined)) {
      setConfirmation(body);
      return;
    }
    if (body.status !== saved.status || Object.keys(body).length > 1) saveProgress(body);
  }

  const fieldProps = (name: "hours" | "evidence" | "notes") => ({
    id: `${id}-${name}`,
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
    ...register(name),
  });
  const fieldError = (name: "hours" | "evidence" | "notes") => (
    <div aria-live="polite">{errors[name] ? <p id={`${id}-${name}-error`} className="form-error">{errors[name]?.message}</p> : null}</div>
  );

  return (
    <li className={s.progressModule}>
      <div className={s.actions}>
        <h4 id={id}>{module.title}</h4>
        <span className={module.validated ? `${s.estado} ${s.ok}` : s.detailBadge} role="status">
          {module.validated ? "Validado" : STATES[saved.status]}
        </span>
      </div>
      <details className={s.progressEditor}>
        <summary>Editar avance <span className="sr-only">de {module.title}</span></summary>
        <form className={s.studyForm} aria-labelledby={id} autoComplete="off" noValidate onSubmit={handleSubmit(submit)}>
          <fieldset className={s.progressFields} disabled={save.isPending}>
            <fieldset>
              <legend>Estado</legend>
              <Controller name="status" control={control} render={({ field }) => (
                <div className={s.progressSegments}>
                  {STATE_OPTIONS.map(([value, label]) => (
                    <label key={value}>
                      <input type="radio" name={field.name} value={value}
                        checked={(module.validated ? "completed" : field.value) === value}
                        disabled={module.validated && value !== "completed"}
                        onChange={field.onChange} onBlur={field.onBlur} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              )} />
            </fieldset>
            <div className={s.studyField}>
              <label htmlFor={`${id}-hours`}>Horas dedicadas</label>
              <input type="text" inputMode="numeric" {...fieldProps("hours")} />
              {fieldError("hours")}
            </div>
            <div className={s.studyField}>
              <label htmlFor={`${id}-evidence`}>Enlace de evidencia</label>
              <input type="url" spellCheck={false} {...fieldProps("evidence")} />
              {fieldError("evidence")}
            </div>
            <div className={s.studyField}>
              <label htmlFor={`${id}-notes`}>Notas</label>
              <textarea rows={2} {...fieldProps("notes")} />
              {fieldError("notes")}
            </div>
          </fieldset>
          <ProgressMessage message={message} />
          <div className={s.actions}>
            <button className="button button-primary" type="submit" aria-disabled={save.isPending}>
              {save.isPending ? "Guardando…" : "Guardar avance"}
            </button>
            <span className="muted-small" role="status">{save.isSuccess && !message ? "Avance guardado." : ""}</span>
          </div>
        </form>
      </details>
      {confirmation ? (
        <Modal isOpen title="Confirmar cambio de avance" focusTitle backdropClassName={s.studyModal} onClose={() => setConfirmation(null)}
          footer={<>
            <button className="button button-secondary" type="button" onClick={() => setConfirmation(null)}>Cancelar</button>
            <button className="button button-primary" type="button" onClick={() => saveProgress(confirmation)}>Guardar cambios</button>
          </>}>
          <p>{REVIEW_WARNING}</p>
        </Modal>
      ) : null}
    </li>
  );
}

export function MyStudyProgress({ enrollments }: { enrollments: Inscripcion[] }) {
  const selectId = useId();
  const [selectedId, select] = useState<number>();
  const enrollment = enrollments.find((item) => item.id === selectedId) ?? enrollments[0];
  const detail = useQuery({
    queryKey: QK.studyMine(enrollment.id),
    queryFn: () => getMiInscripcion(enrollment.id),
  });

  return (
    <section className={`panel ${s.studyDetail}`} aria-labelledby="mis-rutas-formacion">
      <h3 id="mis-rutas-formacion">Mis rutas <span className="muted-small">· Mi avance</span></h3>
      <div className={s.studyField}>
        <label htmlFor={selectId}>Ruta inscrita</label>
        <select id={selectId} name="ruta-inscrita" value={enrollment.id} onChange={(event) => select(Number(event.target.value))}>
          {enrollments.map((item) => <option key={item.id} value={item.id}>{item.plan_name}</option>)}
        </select>
      </div>
      <ProgressSummary enrollment={detail.data ?? enrollment} />
      {detail.isPending ? <p role="status">Cargando módulos…</p> : null}
      {detail.isError ? (
        <ProgressLoadError message="No se pudo cargar tu avance." retry={() => void detail.refetch()} />
      ) : null}
      {detail.data?.modules.length ? (
        <ol className={s.progressList} role="list" key={enrollment.id}>
          {detail.data.modules.map((module) => <ModuleProgressForm key={module.id} enrollmentId={enrollment.id} module={module} />)}
        </ol>
      ) : detail.isSuccess ? <p className="muted-small">Esta ruta todavía no tiene módulos.</p> : null}
    </section>
  );
}

export function PortalStudyProgress() {
  const enrollments = useQuery({ queryKey: QK.studyMe(), queryFn: getMisInscripciones });
  if (enrollments.isSuccess && !enrollments.data.length) return null;

  return (
    <div className={s.studyRoutes}>
      {enrollments.isPending ? <p role="status">Cargando inscripciones…</p> : null}
      {enrollments.isError ? (
        <ProgressLoadError message="No se pudieron cargar tus inscripciones." retry={() => void enrollments.refetch()} />
      ) : null}
      {enrollments.data?.length ? <MyStudyProgress enrollments={enrollments.data} /> : null}
    </div>
  );
}

function TeamModule({ module, enrollmentId, canValidate }: {
  module: AvanceModulo;
  enrollmentId: number;
  canValidate: boolean;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const client = useQueryClient();
  const validation = useMutation({
    scope: { id: `study-team-${enrollmentId}` },
    mutationFn: validarModulo,
    onSuccess: async () => {
      if (document.activeElement === button.current) title.current?.focus();
      client.setQueryData<InscripcionDetalle>(QK.studyTeamDetail(enrollmentId), (detail) => detail && ({
        ...detail,
        modules: detail.modules.map((item) => item.id === module.id ? { ...item, status: "validated", validated: true } : item),
      }));
      await Promise.all([
        client.invalidateQueries({ queryKey: QK.studyTeam() }),
        client.invalidateQueries({ queryKey: QK.miProgreso() }),
        client.invalidateQueries({ queryKey: QK.progresoEquipo() }),
      ]);
    },
    onError: (error) => {
      notifyError("No se pudo validar el módulo", mutationError(error));
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: QK.studyTeam() });
      }
    },
  });
  const progressId = module.progress_id;
  const evidence = module.evidence_url;
  const evidenceLink = evidence && URL.canParse(evidence) && ["https:", "http:"].includes(new URL(evidence).protocol);
  const status = module.validated ? "Validado" : STATES[editableStatus(module)];

  return (
    <li className={s.progressModule}>
      <div className={s.actions}>
        <h4 id={id} ref={title} tabIndex={-1}>{module.title}</h4>
        <span className={status === "Validado" ? `${s.estado} ${s.ok}` : s.detailBadge} role="status">{status}</span>
      </div>
      {module.hours_spent !== null ? <p>{NUMBER.format(module.hours_spent)} h registradas</p> : null}
      {evidenceLink ? <a className={s.detailLink} href={evidence} target="_blank" rel="noopener noreferrer">Abrir evidencia (nueva pestaña)</a>
        : evidence ? <p>{evidence}</p> : null}
      {module.notes ? <p className={s.progressNotes}>{module.notes}</p> : null}
      {canValidate && module.status === "completed" && progressId !== null ? (
        <div className={s.actions}>
          <button ref={button} className="button button-primary" type="button" aria-describedby={id}
            aria-disabled={validation.isPending} onClick={() => { if (!validation.isPending) validation.mutate(progressId); }}>
            {validation.isPending ? "Validando…" : "Validar"}
          </button>
        </div>
      ) : null}
      <ProgressMessage message={validation.error ? mutationError(validation.error) : undefined} />
    </li>
  );
}

function TeamProgressDetail({ row, userId, close }: { row: FilaEquipo; userId: number | undefined; close: () => void }) {
  const detail = useQuery({
    queryKey: QK.studyTeamDetail(row.enrollment_id),
    queryFn: () => getDetalleEquipo(row.enrollment_id),
  });
  return (
    <Modal isOpen title={`${row.user_name} · ${row.plan_name}`} focusTitle backdropClassName={s.studyModal} onClose={close}>
      <div className={s.studyDetail}>
        {detail.isPending ? <p role="status">Cargando avance…</p> : null}
        {detail.isError ? <ProgressLoadError message="No se pudo cargar el detalle." retry={() => void detail.refetch()} /> : null}
        {detail.data ? (
          <>
            <ProgressSummary enrollment={detail.data} />
            {detail.data.modules.length ? (
              <ol className={s.progressList} role="list">
                {detail.data.modules.map((module) => (
                  <TeamModule key={module.id} module={module} enrollmentId={row.enrollment_id}
                    canValidate={userId !== undefined && row.user_id !== userId} />
                ))}
              </ol>
            ) : <p className="muted-small">Esta ruta todavía no tiene módulos.</p>}
          </>
        ) : null}
      </div>
    </Modal>
  );
}

export function TeamStudyProgress({ userId }: { userId: number | undefined }) {
  const [selected, select] = useState<FilaEquipo | null>(null);
  const team = useQuery({ queryKey: QK.studyTeam(), queryFn: getAvanceEquipo });
  const rows = (team.data ?? []).slice().sort((a, b) => b.pending_validation - a.pending_validation);

  function detailButton(row: FilaEquipo) {
    return (
      <button className="button button-secondary" type="button"
        aria-label={`Ver avance de ${row.user_name} en ${row.plan_name}`} onClick={() => select(row)}>Ver avance</button>
    );
  }

  return (
    <section className={`panel ${s.studyDetail}`} aria-labelledby="avance-equipo-formacion">
      <h3 id="avance-equipo-formacion">Avance del equipo</h3>
      {team.isPending ? <p role="status">Cargando avance del equipo…</p> : null}
      {team.isError ? <ProgressLoadError message="No se pudo cargar el avance del equipo." retry={() => void team.refetch()} /> : null}
      {team.isSuccess && !rows.length ? <p className="muted-small">El equipo todavía no tiene inscripciones.</p> : null}
      {rows.length ? (
        <>
          <table className={s.teamProgressTable} aria-labelledby="avance-equipo-formacion">
            <thead>
              <tr>
                <th scope="col">Persona</th>
                <th scope="col">Ruta</th>
                <th scope="col">Avance</th>
                <th scope="col">Módulos hechos</th>
                <th scope="col" aria-sort="descending">Por validar</th>
                <th scope="col"><span className="sr-only">Detalle</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.enrollment_id}>
                  <th scope="row">{row.user_name}</th>
                  <td>{row.plan_name}</td>
                  <td>{NUMBER.format(row.percent)}&nbsp;%</td>
                  <td>{NUMBER.format(row.modules_done)} / {NUMBER.format(row.modules_total)}</td>
                  <td>{NUMBER.format(row.pending_validation)}</td>
                  <td>{detailButton(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className={s.teamProgressCards} role="list">
            {rows.map((row) => (
              <li key={row.enrollment_id} className={s.ruta}>
                <h4>{row.user_name}</h4>
                <p>{row.plan_name}</p>
                <dl>
                  <dt>Avance</dt><dd>{NUMBER.format(row.percent)}&nbsp;%</dd>
                  <dt>Módulos hechos</dt><dd>{NUMBER.format(row.modules_done)} / {NUMBER.format(row.modules_total)}</dd>
                  <dt>Por validar</dt><dd>{NUMBER.format(row.pending_validation)}</dd>
                </dl>
                <div className={s.actions}>{detailButton(row)}</div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {selected ? <TeamProgressDetail row={selected} userId={userId} close={() => select(null)} /> : null}
    </section>
  );
}

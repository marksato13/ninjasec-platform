"use client";

import {
  Activity, CheckCircle2, Circle, ExternalLink, Eye, EyeOff, Flag, Github,
  MessageSquare, Network, Pencil, Radio, Server, ShieldCheck, Users,
} from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { ProjectAlliances } from "./project-alliances";
import { ProjectInbox } from "./project-inbox";

import { Modal } from "@/components/ui/modal";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/alerts";
import { getProjectPlan } from "@/lib/api/project-plan";
import {
  cambiarFase, fijarEquipos, getGitHubProgress, getPhaseSettings, getSeguimiento, publicarAvance, savePhaseSettings, syncPhaseSettings,
  type Avance, type EstadoFase, type FaseClave, type GitHubProgress, type PhaseInput, type PhaseSettings, type PhaseSyncResult, type VistaSeguimiento,
} from "@/lib/api/tracking";
import { type AuthUser, getStoredUser, isAdminRole } from "@/lib/auth";
import { phaseProgress } from "@/lib/phase-progress";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { upcomingTasks } from "@/lib/upcoming-tasks";
import { phaseSettingsSchema } from "@/lib/validation";

const POLL_MS = 15_000;
const GITHUB_REFRESH_MS = 60_000;
const githubProgressKey = (id: number, userId?: number) => [...QK.trackingPhases(id), "github", userId] as const;

const STYLES = `
.tracking-view {
  display: grid;
  gap: clamp(20px, 4vw, 36px);
  overflow-wrap: anywhere;
}
.tracking-view :is(h2, h3, h4, p, ul, ol) { margin: 0; }
.tracking-view :is(ol, ul) { padding: 0; list-style: none; }
.tracking-view .muted-small { color: var(--muted); }
.tracking-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 28px;
  padding: clamp(14px, 2.5vw, 24px);
  border: 1px solid var(--line);
  border-inline-start: 4px solid var(--primary);
  border-radius: 12px;
  background: var(--panel);
}
.tracking-summary-text { flex: 1 1 18rem; min-width: 0; display: grid; gap: 6px; }
.tracking-summary-text h2 { font-size: clamp(1.4rem, 3vw, 2rem); line-height: 1.15; font-weight: 750; }
.tracking-inline { display: flex; align-items: center; gap: 6px 10px; flex-wrap: wrap; }
.tracking-total { display: flex; align-items: center; gap: 12px; }
.tracking-total svg, .tracking-inline svg, .tracking-list svg { flex: none; }
.tracking-total strong { font-variant-numeric: tabular-nums; }
.tracking-summary-side { display: grid; justify-items: start; gap: 10px; }
.tracking-section { display: grid; align-content: start; gap: 12px; min-width: 0; }
.tracking-section h3 { font-size: 1.15rem; font-weight: 700; }
.tracking-section h4 { font-size: 0.95rem; font-weight: 700; }
.tracking-stages { display: grid; gap: 4px 8px; }
.tracking-stage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px;
  border-block-start: 2px solid var(--line);
}
.tracking-stage[aria-current] {
  background: var(--panel);
  border-block-start-color: var(--primary);
}
.tracking-stage[data-state="done"] { border-block-start-color: var(--success); }
.tracking-stage .tag {
  display: inline-flex;
  align-items: center;
  align-self: start;
  gap: 4px;
  color: var(--text);
  font-size: 0.75rem;
}
.tracking-stage-progress { display: grid; gap: 6px; margin-top: auto; }
.tracking-meter { height: 5px; border-radius: 999px; background: var(--line); overflow: hidden; }
.tracking-meter span { display: block; height: 100%; border-radius: inherit; background: var(--primary); }
.tracking-stage[data-state="done"] .tracking-meter span { background: var(--success); }
.tracking-columns { display: grid; gap: 24px; }
.tracking-work { display: grid; align-content: start; gap: 24px; min-width: 0; }
.tracking-list { display: grid; gap: 10px; }
.tracking-list li { display: flex; align-items: start; gap: 10px; }
.tracking-list li > div { flex: 1; min-width: 0; }
.tracking-list li + li { padding-block-start: 10px; border-top: 1px solid var(--line); }
.tracking-actions {
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
}
.tracking-action-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.tracking-form { display: grid; gap: 12px; }
.tracking-field { display: grid; gap: 4px; }
.tracking-field :is(input, select, textarea) { min-height: 44px; width: 100%; margin: 0; }
.tracking-check { display: flex; align-items: center; gap: 8px; min-height: 44px; width: fit-content; }
.tracking-check input { flex: none; }
.tracking-form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.tracking-phase-fields { min-width: 0; margin: 0; padding: 12px; border: 1px solid var(--line); border-radius: 8px; }
.tracking-phase-fields legend { padding-inline: 4px; font-weight: 700; }
.tracking-phase-fields .toggle-switch { min-height: 44px; width: fit-content; }
.tracking-phase-fields .toggle-switch input:focus-visible ~ .toggle-track { outline: 2px solid var(--focus); outline-offset: 3px; }
.tracking-phase-numbers { display: grid; gap: 12px; align-items: start; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); }
.tracking-phase-numbers input { font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) {
  .tracking-phase-fields :is(.toggle-track, .toggle-thumb) { transition: none; }
}
.tracking-timeline li { position: relative; padding: 0 0 20px 36px; display: grid; gap: 4px; }
.tracking-timeline li:last-child { padding-bottom: 0; }
.tracking-timeline li:not(:last-child)::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 12px;
  width: 1px;
  background: var(--line);
}
.tracking-node {
  position: absolute;
  inset: 0 auto auto 0;
  width: 25px;
  height: 25px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--panel);
  color: var(--text);
}
.tracking-view .button {
  min-height: 44px;
  min-width: 44px;
  white-space: normal;
  transition: transform 120ms ease-out;
}
.tracking-view :is(button, a, input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
@media (min-width: 768px) {
  .tracking-summary-side { justify-items: end; }
  .tracking-stages {
    grid-auto-flow: column;
    grid-auto-columns: minmax(7.5rem, 1fr);
    overflow-x: auto;
    padding-block-end: 4px;
  }
}
@media (min-width: 1024px) {
  .tracking-columns--split { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
}
@media (prefers-reduced-motion: reduce) {
  .tracking-view .button { transition: none; }
  .tracking-view .button:active:not(:disabled) { transform: none; }
}
`;

const PHASE_STATUS = {
  done: { label: "Hecha", Icon: CheckCircle2 },
  current: { label: "Actual", Icon: Activity },
  todo: { label: "Pendiente", Icon: Circle },
} satisfies Record<EstadoFase, { label: string; Icon: typeof Circle }>;

const DEVICE_STATUS: Record<string, { label: string; className: string }> = {
  online: { label: "En línea", className: "badge-active" },
  offline: { label: "Sin conexión", className: "badge-pending" },
  unknown: { label: "Sin datos", className: "badge-draft" },
};

function activityTime(iso: string, now: number) {
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + "Z");
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60_000));
  if (minutes < 1) return "hace unos segundos";
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 1440) return `hace ${Math.floor(minutes / 60)} h`;
  return `hace ${Math.floor(minutes / 1440)} d`;
}

function deviceIcon(type: string | null) {
  const name = (type ?? "").toLowerCase();
  if (name.includes("fire") || name.includes("fw")) return ShieldCheck;
  if (name.includes("switch") || name.includes("router") || name.includes("ap")) return Network;
  return Server;
}

function ProgressRing({ value }: { value: number }) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg width="76" height="76" viewBox="0 0 96 96" role="img" aria-label={`Avance total: ${value}%`}>
      <circle cx="48" cy="48" r={radius} fill="none" stroke="var(--line)" strokeWidth="9" />
      {value > 0 && (
        <circle
          cx="48" cy="48" r={radius} fill="none" stroke="var(--primary)" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${(value / 100) * circumference} ${circumference}`} transform="rotate(-90 48 48)"
        />
      )}
      <text x="48" y="54" textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--text)">{value}%</text>
    </svg>
  );
}

class IncompleteGitHubRead extends Error {}

async function readGitHubProgress(id: number, signal: AbortSignal) {
  const result = await getGitHubProgress(id, signal);
  const total = result.repositories.length;
  const read = result.repositories.filter((repo) => repo.status === "ok").length;
  // Un error de consulta deja en caché la última lectura completa.
  if (!read || read < total) {
    throw new IncompleteGitHubRead(read
      ? `Lectura parcial de GitHub (${read} de ${total} repositorios).`
      : "No se pudo leer ningún repositorio de GitHub.");
  }
  return result;
}

function projectProgress(view: VistaSeguimiento, github?: GitHubProgress) {
  if (!github) return view;
  let changed = false;
  const phases = view.phases.map((phase) => {
    const current = github.github_phases[phase.key];
    if (!current || phase.source === "manual") return phase;
    changed = true;
    return { ...phase, source: "repo" as const, percent: current.percent };
  });
  const weight = phases.reduce((sum, phase) => sum + (phase.weight ?? 1), 0);
  if (!changed || !weight) return view;
  const mean = phases.reduce((sum, phase) => sum + (phase.percent ?? 0) * (phase.weight ?? 1), 0) / weight;
  // El backend redondea los empates al entero par.
  const rounded = mean % 1 === 0.5 ? 2 * Math.round(mean / 2) : Math.round(mean);
  return { ...view, phases, progress_percent: rounded };
}

function githubStatus(error: Error | null, data: GitHubProgress | undefined, updatedAt: number, now: number) {
  if (error) {
    let reason = "No se pudo actualizar el avance de GitHub.";
    if (error instanceof IncompleteGitHubRead) reason = error.message;
    if (error instanceof ApiError && error.status === 503) reason = "La aplicación de GitHub no está configurada.";
    return reason + (data ? " Se muestra la última lectura completa." : " Se muestra el seguimiento guardado.");
  }
  if (!data) return "Esperando conexión con GitHub…";
  if (!Object.keys(data.github_phases).length) {
    if (data.repositories.length > 0 && data.repositories.every((repo) => repo.milestones === 0)) {
      return "GitHub no devolvió hitos. Para calcular el avance, vincula un hito a una etapa y asígnale issues.";
    }
    return "No hay hitos con issues vinculados a estas etapas. Revisa los nombres de los hitos y sus issues.";
  }
  const time = new Date(updatedAt).toISOString();
  return <>GitHub actualizado <time dateTime={time}>{activityTime(time, now)}</time>. Sincroniza para guardar el avance.</>;
}

function PhasePath({ phases, github, linked }: {
  phases: VistaSeguimiento["phases"]; github?: GitHubProgress; linked: boolean;
}) {
  return (
    <section className="tracking-section">
      <h3>Recorrido de etapas</h3>
      {phases.length === 0 ? (
        <p className="muted-small">Todavía no se han definido etapas.</p>
      ) : (
        <ol className="tracking-stages" aria-label="Etapas del proyecto" role="list" tabIndex={0}>
          {phases.map((phase) => {
            const { label, Icon } = PHASE_STATUS[phase.state];
            const counts = phase.source === "repo" ? github?.github_phases[phase.key] : undefined;
            const percent = linked && phase.source === "linea" && !phase.tasks_total && !phase.percent
              ? null : phaseProgress(phase);
            return (
              <li key={phase.key} className="tracking-stage" data-state={phase.state}
                aria-current={phase.state === "current" ? "step" : undefined}>
                <span className="tracking-inline muted-small"><Icon size={16} aria-hidden="true" /> {label}</span>
                <strong>{phase.label}</strong>
                {phase.description && <p className="muted-small">{phase.description}</p>}
                {phase.source === "repo" && (
                  <span className="tag"><Github size={12} aria-hidden="true" /> {linked && !counts ? "GitHub · guardado" : "Desde GitHub"}</span>
                )}
                {counts && <span className="muted-small">{counts.closed} de {counts.total} issues cerrados</span>}
                {linked && phase.source === "manual" && <span className="tag">Avance manual</span>}
                <div className="tracking-stage-progress">
                  <span>{percent === null ? "Sin tareas" : `${percent}%`}</span>
                  <div className="tracking-meter" aria-hidden="true">
                    <span style={{ width: `${percent ?? 0}%` }} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function PhaseSettingsForm({ view, phases, now, saving, onSave, onClose }: {
  view: VistaSeguimiento; phases: PhaseSettings[]; now: number; saving: boolean;
  onSave: (phases: PhaseInput[]) => Promise<PhaseSettings[]>; onClose: () => void;
}) {
  const cache = useQueryClient();
  const formId = useId();
  const { register, handleSubmit, setError, clearErrors, formState: { errors, isSubmitting, isDirty } } = useForm<z.infer<typeof phaseSettingsSchema>>({
    resolver: zodResolver(phaseSettingsSchema),
    mode: "onTouched",
    defaultValues: {
      phases: phases.map(({ key, label, description, enabled, weight, percent }) => ({
        key, label, description: description ?? "", enabled, weight: String(weight), percent: percent?.toString() ?? "",
      })),
    },
  });

  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const submit = handleSubmit(async ({ phases: values }) => {
    clearErrors();
    try {
      await onSave(values.map(({ description, weight, percent, ...phase }) => ({
        ...phase, description: description.trim() || null, weight: Number(weight), percent: percent === "" ? null : Number(percent),
      })));
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudieron guardar las etapas.";
      if (error instanceof ApiError && error.status === 409) {
        const queryKey = QK.tracking(view.id);
        await cache.invalidateQueries({ queryKey });
        const current = cache.getQueryData<VistaSeguimiento>(queryKey)?.phase ?? view.phase;
        const index = values.findIndex((phase) => phase.key === current && !phase.enabled);
        if (index !== -1) {
          setError(`phases.${index}.enabled`, { type: "server", message });
          return;
        }
      }
      setError("root", { type: "server", message });
    }
  });

  return (
    <form className="tracking-form" autoComplete="off" noValidate onSubmit={submit}>
      {phases.map((phase, index) => {
        const id = `${formId}-${index}`;
        const issue = errors.phases?.[index];
        return (
          <fieldset className="tracking-form tracking-phase-fields" key={phase.key} disabled={isSubmitting}>
            <legend>{phase.default_label}</legend>
            <div className="tracking-field">
              <label htmlFor={`${id}-label`}>Nombre</label>
              <span className="muted-small" id={`${id}-default`}>Por defecto: {phase.default_label}</span>
              <input id={`${id}-label`} className="input" required minLength={2} maxLength={60} {...register(`phases.${index}.label`)}
                aria-invalid={Boolean(issue?.label)} aria-describedby={`${id}-default${issue?.label ? ` ${id}-label-error` : ""}`} />
              {issue?.label && <span className="form-error" id={`${id}-label-error`}>{issue.label.message}</span>}
            </div>
            <div className="tracking-field">
              <label htmlFor={`${id}-description`}>Descripción (opcional)</label>
              <textarea id={`${id}-description`} className="input" rows={2} maxLength={200} {...register(`phases.${index}.description`)}
                aria-invalid={Boolean(issue?.description)} aria-describedby={issue?.description ? `${id}-description-error` : undefined} />
              {issue?.description && <span className="form-error" id={`${id}-description-error`}>{issue.description.message}</span>}
            </div>
            <div>
              <label className="toggle-switch">
                <input type="checkbox" role="switch" {...register(`phases.${index}.enabled`, {
                  onChange: () => clearErrors(`phases.${index}.enabled`),
                })} aria-invalid={Boolean(issue?.enabled)} aria-describedby={issue?.enabled ? `${id}-enabled-error` : undefined} />
                <span className="toggle-track" aria-hidden="true"><span className="toggle-thumb" /></span>
                Aplica a este proyecto
              </label>
              {issue?.enabled && <p className="form-error" role="alert" id={`${id}-enabled-error`}>{issue.enabled.message}</p>}
            </div>
            <div className="tracking-phase-numbers">
              <div className="tracking-field">
                <label htmlFor={`${id}-weight`}>Peso (0–10)</label>
                <input id={`${id}-weight`} className="input" inputMode="numeric" required {...register(`phases.${index}.weight`)}
                  aria-invalid={Boolean(issue?.weight)} aria-describedby={issue?.weight ? `${id}-weight-error` : undefined} />
                {issue?.weight && <span className="form-error" id={`${id}-weight-error`}>{issue.weight.message}</span>}
              </div>
              <div className="tracking-field">
                <label htmlFor={`${id}-percent`}>Porcentaje manual (0–100 %)</label>
                <span className="muted-small" id={`${id}-automatic`}>Vacío: Automático</span>
                <input id={`${id}-percent`} className="input" inputMode="numeric" placeholder="Automático" {...register(`phases.${index}.percent`)}
                  aria-invalid={Boolean(issue?.percent)} aria-describedby={`${id}-automatic${issue?.percent ? ` ${id}-percent-error` : ""}`} />
                {issue?.percent && <span className="form-error" id={`${id}-percent-error`}>{issue.percent.message}</span>}
              </div>
            </div>
            {phase.repo_percent !== null && <p className="muted-small">
              GitHub: {phase.repo_percent}&nbsp;%{phase.repo_synced_at ? (
                <> (sincronizado <time dateTime={phase.repo_synced_at}>{activityTime(phase.repo_synced_at, now)}</time>)</>
              ) : null}
            </p>}
          </fieldset>
        );
      })}
      {errors.root?.message && <p className="form-error" role="alert">{errors.root.message}</p>}
      <div className="tracking-form-actions">
        <button className="button button-ghost" type="button" disabled={isSubmitting} onClick={onClose}>Cerrar</button>
        <button className="button button-primary" type="submit" disabled={saving || isSubmitting}>
          {isSubmitting ? "Guardando…" : "Guardar etapas"}
        </button>
      </div>
    </form>
  );
}

function repositoryResult({ name, status, milestones, manifest }: PhaseSyncResult["repositories"][number]) {
  if (status === "sin_app") return `${name} necesita la aplicación de GitHub. Instálala y vuelve a sincronizar.`;
  if (status === "error") return `No se pudo leer ${name}. Intenta sincronizar de nuevo.`;
  const count = milestones === 1 ? "1 hito leído" : `${milestones} hitos leídos`;
  const result = `${name} · ${count}`;
  if (manifest === false) return `${result} · sin ninjatech.json. Se buscan hitos por nombre o clave de etapa.`;
  return manifest ? `${result} · con ninjatech.json` : result;
}

function TeamActions({ view, now, onChange }: { view: VistaSeguimiento; now: number; onChange: (view: VistaSeguimiento) => void }) {
  const cache = useQueryClient();
  const planKey = QK.projectPlan(view.id);
  const plan = useQuery({ queryKey: planKey, queryFn: ({ signal }) => getProjectPlan(view.id, signal) });
  const [modal, setModal] = useState<"phase" | "edit-phases" | "update" | null>(null);
  const [phase, setPhase] = useState<string>(view.phase);
  const [note, setNote] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");
  const [milestone, setMilestone] = useState(false);
  const [visible, setVisible] = useState(true);
  const [deviceDraft, setDeviceDraft] = useState<number[] | null>(null);
  const viewer = getStoredUser();
  const canEditPhases = isAdminRole(viewer?.role ?? "");
  const editingPhases = canEditPhases && modal === "edit-phases";
  const phaseSettingsKey = QK.trackingPhases(view.id);
  const phaseSettings = useQuery({
    queryKey: phaseSettingsKey,
    queryFn: ({ signal }) => getPhaseSettings(view.id, signal),
    enabled: editingPhases,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const candidates = view.candidate_devices;
  const devices = (candidates ?? []).filter((device) =>
    deviceDraft === null ? device.linked : deviceDraft.includes(device.id)
  ).map((device) => device.id);
  const phaseOptions = view.phases;
  const planApproved = plan.data?.approved;
  const canChangePhase = !plan.isPending && !planApproved;
  const validPhase = canChangePhase && phase !== view.phase && phaseOptions.some((option) => option.key === phase);
  const validTitle = title.trim().length >= 3;
  const closeModal = () => setModal(null);
  const fail = (message: string) => (error: unknown) =>
    notifyError(message, error instanceof Error ? error.message : undefined);

  const changePhase = useMutation({
    mutationFn: () => cambiarFase(view.id, phase as FaseClave, note),
    onSuccess: (updated) => {
      setModal((current) => current === "phase" ? null : current);
      onChange(updated);
      setNote("");
      notifySuccess("Etapa actualizada", "El cliente ya la ve en el recorrido.");
    },
    onError: async (error) => {
      void fail("No se pudo cambiar la etapa")(error);
      if (error instanceof ApiError && error.status === 409) {
        await Promise.all([
          cache.invalidateQueries({ queryKey: planKey }),
          cache.invalidateQueries({ queryKey: QK.tracking(view.id) }),
        ]);
      }
    },
  });

  const postUpdate = useMutation({
    mutationFn: () => publicarAvance(view.id, {
      title, body: body || null, kind: milestone ? "milestone" : "update",
      link_url: url || null, visible_to_client: visible,
    }),
    onSuccess: (updated) => {
      setModal((current) => current === "update" ? null : current);
      onChange(updated);
      setTitle("");
      setBody("");
      setUrl("");
      setMilestone(false);
      notifySuccess(visible ? "Avance publicado" : "Nota interna guardada");
    },
    onError: fail("No se pudo guardar el avance"),
  });

  const saveDevices = useMutation({
    mutationFn: () => fijarEquipos(view.id, devices),
    onSuccess: (updated) => {
      onChange(updated);
      setDeviceDraft(null);
      notifySuccess("Equipos actualizados");
    },
    onError: fail("No se pudieron guardar los equipos"),
  });

  async function refreshPhases(phases: PhaseSettings[], github?: GitHubProgress) {
    await cache.cancelQueries({ queryKey: phaseSettingsKey });
    cache.setQueryData(phaseSettingsKey, phases);
    const key = githubProgressKey(view.id, viewer?.id);
    if (github?.github_phases && viewer?.id && viewer.id === getStoredUser()?.id) {
      cache.setQueryData(key, github);
    } else if (!github?.github_phases) {
      // Cambiar un rótulo también cambia qué hitos le corresponden.
      void cache.invalidateQueries({ queryKey: key });
    }
    await cache.invalidateQueries({ queryKey: QK.tracking(view.id) });
  }

  const savePhases = useMutation({
    mutationFn: (phases: PhaseInput[]) => savePhaseSettings(view.id, phases),
    onSuccess: async (phases) => {
      await refreshPhases(phases);
      closeModal();
      notifySuccess("Etapas guardadas");
    },
  });

  const syncPhases = useMutation({
    mutationFn: () => syncPhaseSettings(view.id),
    onMutate: () => cache.getQueryData<AuthUser>(QK.me())?.id,
    onSuccess: async ({ phases, repositories, github_phases }, _variables, userId) => {
      const read = repositories.filter((repo) => repo.status === "ok").length;
      const results = repositories.map(repositoryResult).join(" · ");
      if (!read) {
        notifyError("No se leyó ningún repositorio de GitHub", results || "Vincula un repositorio al proyecto y vuelve a sincronizar.");
        return;
      }
      if (read < repositories.length) {
        notifyWarning(`Lectura parcial de GitHub (${read} de ${repositories.length})`, `Se conserva el avance anterior. ${results}`);
        return;
      }
      // Mis tareas y el Centro de mando comparten esta consulta personal.
      // Si el panel está cerrado, se leerá al abrirlo y no durante la sincronización.
      const sameUser = userId && userId === cache.getQueryData<AuthUser>(QK.me())?.id;
      await Promise.all([
        refreshPhases(phases, { repositories, github_phases }),
        sameUser && cache.invalidateQueries({
          queryKey: QK.myGitHubTasks(userId), exact: true, refetchType: "active",
        }),
        sameUser && cache.invalidateQueries({
          queryKey: QK.teamGitHubTasks(view.id, userId), exact: true, refetchType: "active",
        }),
      ]);
      notifySuccess("Sincronización con GitHub completada", results);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 503) {
        return notifyError("La GitHub App no está configurada en el servidor");
      }
      return notifyError("No se pudo sincronizar con GitHub", "Verifica los repositorios vinculados al proyecto e inténtalo de nuevo.");
    },
  });

  const isSaving = changePhase.isPending || postUpdate.isPending || saveDevices.isPending || savePhases.isPending || syncPhases.isPending;

  function submitPhase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (validPhase && !isSaving) changePhase.mutate();
  }

  function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (validTitle && !isSaving) postUpdate.mutate();
  }

  return (
    <section className="tracking-section tracking-actions">
      <h3>Acciones del equipo</h3>
      <div className="tracking-action-buttons">
        <button className="button button-primary" type="button" aria-haspopup="dialog"
          onClick={() => setModal("update")}>
          <MessageSquare size={16} aria-hidden="true" /> Publicar avance
        </button>
        {!planApproved && (
          <button className="button button-ghost" type="button" aria-haspopup="dialog"
            disabled={!canChangePhase || phaseOptions.length === 0}
            onClick={() => {
              if (!changePhase.isPending) setPhase(view.phase);
              setModal("phase");
            }}>
            <Flag size={16} aria-hidden="true" /> Cambiar etapa
          </button>
        )}
        {canEditPhases && <>
          <button className="button button-ghost" type="button" aria-haspopup="dialog" aria-disabled={isSaving}
            onClick={() => { if (!isSaving) setModal("edit-phases"); }}>
            <Pencil size={16} aria-hidden="true" /> Editar etapas
          </button>
          <button className="button button-ghost" type="button" disabled={isSaving || editingPhases}
            onClick={() => syncPhases.mutate()}>
            <Github size={16} aria-hidden="true" />
            <span aria-live="polite">{syncPhases.isPending ? "Sincronizando con GitHub…" : "Sincronizar con GitHub"}</span>
          </button>
        </>}
      </div>
      {canEditPhases && syncPhases.data && (
        <details style={{ overflowWrap: "anywhere" }}>
          <summary>Resultado de la última lectura de GitHub</summary>
          {!syncPhases.data.repositories.length && <p>No se encontraron repositorios.</p>}
          {syncPhases.data.repositories.some((repo) => repo.status !== "ok") && (
            <p>Se conserva el avance anterior hasta que se puedan leer todos los repositorios.</p>
          )}
          <ul>
            {syncPhases.data.repositories.map((repo, index) => (
              <li key={index}>{repositoryResult(repo)}</li>
            ))}
          </ul>
        </details>
      )}
      {planApproved && <p className="muted-small">Para cambiar de etapa, cierra o reabre pasos en la pestaña Plan.</p>}
      {candidates !== null && (
        <section className="tracking-section">
          <h4>Equipos vinculados</h4>
          {candidates.length === 0 ? (
            <p className="muted-small">Este cliente no tiene equipos registrados. Puedes registrarlos en Dispositivos.</p>
          ) : (
            <div>
              {candidates.map((device) => (
                <label key={device.id} className="tracking-check">
                  <input type="checkbox" checked={devices.includes(device.id)} disabled={saveDevices.isPending}
                    onChange={(event) => setDeviceDraft(event.target.checked
                      ? [...devices, device.id]
                      : devices.filter((id) => id !== device.id))} />
                  <span>{device.hostname} <span className="muted-small">{device.vendor ?? device.type}</span></span>
                </label>
              ))}
              <button className="button button-ghost" type="button" disabled={isSaving || deviceDraft === null}
                onClick={() => saveDevices.mutate()}>
                {saveDevices.isPending ? "Guardando equipos…" : "Guardar equipos"}
              </button>
            </div>
          )}
        </section>
      )}

      <Modal isOpen={editingPhases} onClose={() => { if (!savePhases.isPending) closeModal(); }} title="Editar etapas">
        {phaseSettings.isFetching ? <p role="status">Cargando etapas…</p> : phaseSettings.data?.length && !phaseSettings.isError ? (
          <PhaseSettingsForm view={view} phases={phaseSettings.data} now={now} saving={isSaving}
            onSave={savePhases.mutateAsync} onClose={closeModal} />
        ) : (
          <div className="tracking-form">
            <p className="form-error" role="alert">No se pudieron cargar las etapas.</p>
            <button className="button button-ghost" type="button" onClick={() => void phaseSettings.refetch()}>Reintentar</button>
          </div>
        )}
      </Modal>

      <Modal isOpen={modal === "phase"} onClose={closeModal} title="Cambiar etapa">
        <form className="tracking-form" onSubmit={submitPhase}>
          <label className="tracking-field">
            Etapa
            <select className="input" value={phase} autoFocus onChange={(event) => setPhase(event.target.value)}>
              {!phaseOptions.some((option) => option.key === phase) && <option value={phase} disabled>Elige una etapa</option>}
              {phaseOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select>
          </label>
          <label className="tracking-field">
            Mensaje para el cliente (opcional)
            <textarea className="input" rows={2} maxLength={1000} value={note}
              onChange={(event) => setNote(event.target.value)} />
          </label>
          {planApproved && <p className="muted-small">La etapa ahora se gestiona desde la pestaña Plan.</p>}
          <div className="tracking-form-actions">
            <button className="button button-ghost" type="button" onClick={closeModal}>Cerrar</button>
            <button className="button button-primary" type="submit" disabled={!validPhase || isSaving}>
              {changePhase.isPending ? "Cambiando etapa…" : "Cambiar etapa"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={modal === "update"} onClose={closeModal} title="Publicar avance">
        <form className="tracking-form" onSubmit={submitUpdate}>
          <label className="tracking-field">
            Título
            <input className="input" autoFocus required minLength={3} maxLength={160} value={title}
              onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="tracking-field">
            Detalle (opcional)
            <textarea className="input" rows={3} maxLength={4000} value={body}
              onChange={(event) => setBody(event.target.value)} />
          </label>
          <label className="tracking-field">
            {view.line === "dev" ? "Enlace a la demo o a las pruebas (opcional)" : "Enlace (opcional)"}
            <input className="input" type="url" value={url} onChange={(event) => setUrl(event.target.value)} />
          </label>
          <div>
            <label className="tracking-check">
              <input type="checkbox" checked={milestone} onChange={(event) => setMilestone(event.target.checked)} />
              Marcar como hito
            </label>
            <label className="tracking-check">
              <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
              Visible para el cliente
            </label>
          </div>
          <div className="tracking-form-actions">
            <button className="button button-ghost" type="button" onClick={closeModal}>Cerrar</button>
            <button className="button button-primary" type="submit" disabled={!validTitle || isSaving}>
              {postUpdate.isPending ? "Guardando…" : visible ? "Publicar avance" : "Guardar nota interna"}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

function UpdateTimeline({ updates, now }: { updates: Avance[]; now: number }) {
  return (
    <section className="tracking-section">
      <h3>Historial de avances</h3>
      {updates.length === 0 ? (
        <p className="muted-small">Todavía no hay avances registrados.</p>
      ) : (
        <ol className="tracking-timeline" role="list">
          {updates.map((update) => {
            const Icon = update.kind === "phase_change" || update.kind === "milestone"
              ? Flag : update.kind === "task_done" ? CheckCircle2 : MessageSquare;
            return (
              <li key={update.id}>
                <span className="tracking-node" aria-hidden="true"><Icon size={14} aria-hidden="true" /></span>
                <div className="tracking-inline">
                  <strong>{update.title}</strong>
                  {update.kind === "milestone" && <span className="badge badge-active">Hito</span>}
                  {!update.visible_to_client && <span className="badge badge-pending">Interna</span>}
                </div>
                <p className="muted-small">
                  <time dateTime={update.created_at}>{activityTime(update.created_at, now)}</time>
                  {update.author && ` · ${update.author}`}
                </p>
                {update.body && <p>{update.body}</p>}
                {update.link_url && (
                  <div>
                    <a className="button button-ghost" href={update.link_url} target="_blank" rel="noopener noreferrer"
                      aria-label={`Abrir enlace de ${update.title} (nueva pestaña)`}>
                      <ExternalLink size={14} aria-hidden="true" /> Abrir enlace
                    </a>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

const centerLinks = [
  { value: "resumen", label: "Resumen", icon: Activity },
  { value: "alianzas", label: "Alianzas", icon: Users },
  { value: "inbox", label: "Inbox", icon: MessageSquare },
] as const;

export function SeguimientoVista({
  proyectoId,
  modo,
  teamSummary,
  readOnly = false,
  section,
}: {
  proyectoId: number;
  modo: "cliente" | "equipo";
  teamSummary?: (access: { canManageTeam: boolean; hasRepository: boolean }) => ReactNode;
  readOnly?: boolean;
  section?: typeof centerLinks[number]["value"];
}) {
  const cache = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const [preview, setPreview] = useState(false);
  const trackingKey = QK.tracking(proyectoId);
  const query = useQuery({
    queryKey: trackingKey,
    queryFn: () => getSeguimiento(proyectoId),
    refetchInterval: POLL_MS,
  });

  const viewer = modo === "equipo" && !preview && query.isSuccess && query.data.can_manage
    && query.data.has_github_repository && query.data.status !== "completed" ? getStoredUser() : null;
  const linked = Boolean(viewer?.id && isAdminRole(viewer.role));
  const github = useQuery({
    queryKey: githubProgressKey(proyectoId, viewer?.id),
    queryFn: ({ signal }) => readGitHubProgress(proyectoId, signal),
    enabled: linked,
    staleTime: GITHUB_REFRESH_MS,
    refetchInterval: GITHUB_REFRESH_MS,
    retry: false,
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), POLL_MS);
    return () => clearInterval(timer);
  }, []);

  const teamView = modo === "equipo" && !preview && query.isSuccess && query.data.can_manage;
  const admin = teamView && !readOnly && query.data.can_manage_team === true
    && isAdminRole(getStoredUser()?.role ?? "");
  const active = teamView && (section !== "alianzas" || admin) ? section : undefined;

  useEffect(() => {
    if (!active) return;
    const target = document.getElementById(`centro-${active}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  }, [active, proyectoId]);

  if (query.isLoading) return <div className="state-panel">Preparando el recorrido…</div>;
  if (query.error || !query.data) {
    return <div className="state-panel" role="alert">No pudimos cargar este proyecto. Puede que ya no exista o que no tengas acceso.</div>;
  }

  const denied = github.isError && github.error instanceof ApiError && [401, 403, 404, 422].includes(github.error.status);
  const progress = linked && !denied ? github.data : undefined;
  const view = projectProgress(query.data, progress);
  const unknown = linked && !view.tasks_total && !view.progress_percent && view.phases.every((phase) => phase.source === "linea");
  const upcoming = upcomingTasks(view);
  const canManage = modo === "equipo" && view.can_manage;
  const showActions = canManage && !preview;
  const hasDevices = view.devices.length > 0;
  const updates = preview ? view.updates.filter((update) => update.visible_to_client) : view.updates;
  const currentPhase = view.phases.find((phase) => phase.state === "current")
    ?? view.phases.find((phase) => phase.key === view.phase);

  const overview = (
    <Fragment key="resumen">
      <section id="centro-resumen" tabIndex={-1} className="tracking-summary scroll-mt-24">
        <div className="tracking-summary-text">
          <div className="tracking-inline">
            <span>{view.line === "dev" ? "Desarrollo" : "Infraestructura"}</span>
            {view.paused && <span className="badge badge-pending">En pausa</span>}
            {view.status === "completed" && <span className="badge badge-archived">Completado</span>}
          </div>
          <h2>{view.name}</h2>
          <p>Etapa actual <strong>{currentPhase?.label ?? "Sin definir"}</strong></p>
          <p className="tracking-inline muted-small">
            <Radio size={14} aria-hidden="true" />
            {view.last_activity_at ? (
              <span>Última actividad <time dateTime={view.last_activity_at}>{activityTime(view.last_activity_at, now)}</time></span>
            ) : "Aún no hay actividad"}
          </p>
          {view.description && <p className="muted-small">{view.description}</p>}
        </div>
        <div className="tracking-summary-side">
          <div className="tracking-total">
            {!unknown && <ProgressRing value={view.progress_percent} />}
            <div>
              <strong>Avance total</strong>
              <p className="muted-small">{linked && !view.tasks_total
                ? "Sin tareas internas" : `${view.tasks_done}/${view.tasks_total} tareas terminadas`}</p>
              {(view.start_date || view.end_date) && (
                <p className="muted-small">{view.start_date ?? "Sin inicio"} · {view.end_date ?? "Sin fecha de cierre"}</p>
              )}
            </div>
          </div>
          {canManage && (
            <button className="button button-ghost" type="button"
              onClick={() => setPreview((value) => !value)}>
              {preview ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              {preview ? "Volver al centro de mando" : "Ver como lo ve el cliente"}
            </button>
          )}
        </div>
      </section>

      <PhasePath phases={view.phases} github={progress} linked={linked} />
      {linked && (
        <div className="tracking-inline muted-small">
          <span role="status">
            {github.isFetching ? "Consultando hitos de GitHub…" : githubStatus(github.error, progress, github.dataUpdatedAt, now)}
          </span>
          <button className="button button-ghost" type="button" disabled={github.isFetching}
            onClick={() => void github.refetch()}>{github.isError ? "Reintentar" : "Actualizar hitos"}</button>
        </div>
      )}

      {showActions && teamSummary?.({
        canManageTeam: view.can_manage_team === true,
        hasRepository: view.has_github_repository === true,
      })}
    </Fragment>
  );
  const alliances = !preview && (
    <div key={`alianzas-${view.id}`} id="centro-alianzas" tabIndex={-1}
      className="min-w-0 scroll-mt-24 empty:hidden" role="group" aria-label="Alianzas">
      <ProjectAlliances projectId={view.id} team={modo === "equipo"} readOnly={!admin} />
    </div>
  );
  const inbox = !preview && (
    <div key={`inbox-${view.id}`} id="centro-inbox" tabIndex={-1}
      className="min-w-0 scroll-mt-24" role="group" aria-label="Inbox">
      <ProjectInbox projectId={view.id} team={showActions} hasClient={view.has_client} readOnly={readOnly} />
    </div>
  );
  // Una sección por encima de las otras evita saltos mientras llegan los datos.
  // Las claves estables mantienen el borrador al cambiar de sección.
  const sections = active === "inbox" ? [inbox, overview, alliances]
    : active === "alianzas" ? [alliances, overview, inbox] : [overview, alliances, inbox];
  return (
    <div className="tracking-view">
      <style>{STYLES}</style>
      {showActions && (
        <nav aria-label="Secciones del centro de mando" className="flex flex-wrap gap-2">
          {centerLinks.map(({ value, label, icon: Icon }) => (
            (value !== "alianzas" || admin) && (
              <Link key={value} href={`/dashboard/projects/${view.id}/centro?seccion=${value}`}
                scroll={false} prefetch={false}
                aria-current={(active ?? "resumen") === value ? "location" : undefined}
                className="button button-ghost gap-2 aria-[current=location]:border-[var(--primary)]">
                <Icon size={16} aria-hidden="true" />{label}
              </Link>
            )
          ))}
        </nav>
      )}
      {sections}

      <div className={`tracking-columns${showActions || hasDevices ? " tracking-columns--split" : ""}`}>
        <div className="tracking-work">
          <section className="tracking-section">
            <h3>Ahora</h3>
            {view.now.length === 0 ? (
              <p className="muted-small">No hay tareas en curso.</p>
            ) : (
              <ul className="tracking-list" role="list">
                {view.now.map((task) => (
                  <li key={task.task_id}>
                    <Activity size={17} aria-hidden="true" />
                    <div>
                      <small className="block tabular-nums text-[var(--muted)]">Tarea #{task.task_id}</small>
                      <strong>{task.title}</strong>
                      <p className="muted-small">{task.person}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="tracking-section">
            <h3>Lo próximo</h3>
            {upcoming.length === 0 ? (
              <p className="muted-small">No hay próximas tareas programadas.</p>
            ) : (
              <ol className="tracking-list" role="list">
                {upcoming.map((task, index) => (
                  <li key={task.task_id ?? `legacy-${index}`}>
                    <Circle size={14} aria-hidden="true" />
                    <div>
                      {task.task_id !== null && (
                        <small className="block tabular-nums text-[var(--muted)]">Tarea #{task.task_id}</small>
                      )}
                      <strong>{task.title}</strong>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="tracking-section">
            <h3>Personas asignadas</h3>
            {view.team.length === 0 ? (
              <p className="muted-small">Todavía no hay personas asignadas.</p>
            ) : (
              <ul className="tracking-list" role="list">
                {view.team.map((person) => (
                  <li key={person.name}>
                    <Users size={17} aria-hidden="true" />
                    <div>
                      <strong>{person.name}</strong>
                      <p className="muted-small">{person.role ?? "Equipo"} · {person.done_tasks} hechas, {person.open_tasks} abiertas</p>
                      {person.working_now && <span className="badge badge-active">Trabajando ahora</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {(showActions || hasDevices) && (
          <div className="tracking-work">
            {showActions && !readOnly && <TeamActions key={view.id} view={view} now={now} onChange={(updated) => cache.setQueryData(trackingKey, updated)} />}
            {hasDevices && (
              <section className="tracking-section">
                <h3>Equipos del proyecto</h3>
                <ul className="tracking-list" role="list">
                  {view.devices.map((device) => {
                    const Icon = deviceIcon(device.type);
                    const status = DEVICE_STATUS[device.status] ?? DEVICE_STATUS.unknown;
                    return (
                      <li key={device.id}>
                        <Icon size={18} aria-hidden="true" />
                        <div>
                          <strong>{device.hostname}</strong>
                          <p className="muted-small">{[device.vendor, device.model, device.type].filter(Boolean).join(" · ") || "Equipo"}</p>
                        </div>
                        <span className={`badge ${status.className}`}>{status.label}</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>

      <UpdateTimeline updates={updates} now={now} />
    </div>
  );
}

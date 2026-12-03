"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, FilePenLine, Plus } from "lucide-react";

import { askReason, notifyError, notifySuccess } from "@/lib/alerts";
import {
  approvePlanDraft, assignPlanStep, changePlanStepStatus, discardPlanDraft, getProjectPlan,
  openPlanDraft, savePlanDraft, type PlanStep, type PlanStepStatus, type PlanStepStatusInput, type ProjectPlanView,
} from "@/lib/api/project-plan";
import { PLAN_FORMALITY_LABELS, WORKFLOW_PHASES, WORKFLOW_PHASE_LABELS } from "@/lib/labels";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { EditorPlanBorrador } from "./plan-borrador";
import { AbrirBorradorPlan, AsignarPasoPlan, CerrarPasoPlan } from "./plan-dialogos";

const statuses: Record<PlanStepStatus, { label: string; color: string }> = {
  pending: { label: "Pendiente", color: "text-[var(--muted)]" },
  in_progress: { label: "En curso", color: "text-[var(--text)]" },
  blocked: { label: "Bloqueado", color: "text-[var(--danger)]" },
  done: { label: "Cerrado", color: "text-[var(--success)]" },
  skipped: { label: "Omitido", color: "text-[var(--warning)]" },
};
const missingLabels = { owner: "responsable", due: "fecha", evidence: "documento de evidencia" };

type PlanDialog =
  | { kind: "open" }
  | { kind: "edit"; draftId: number }
  | { kind: "assign" | "close"; stepId: number };

function isClosed(step: PlanStep) {
  return step.status === "done" || step.status === "skipped";
}

function DueDate({ date }: { date: string | null }) {
  return date ? <time dateTime={date}>{date.split("-").reverse().join("/")}</time> : <>Sin fecha</>;
}

function NextAction({ view }: { view: ProjectPlanView }) {
  const action = view.next_action;
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-strong)] p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h4 className="m-0 font-semibold">Siguiente acción</h4>
        <p className="m-0 text-sm" role="status">
          <strong>{view.required_closed} de {view.required_total}</strong> pasos obligatorios cerrados
        </p>
      </div>
      {action ? (
        <div className="grid min-w-0 gap-1">
          <p className="m-0 font-semibold">{action.title}</p>
          <p className="muted-small m-0">{WORKFLOW_PHASE_LABELS[action.phase]} · {statuses[action.status].label}</p>
          <p className="m-0 text-sm">{action.owner_name ?? "Sin responsable"} · <DueDate date={action.due_at} />
            {action.overdue && <strong className="ml-2 text-[var(--danger)]">Vencida</strong>}
          </p>
          {action.blocked_reason && <p className="m-0 text-sm"><strong>Bloqueo:</strong> {action.blocked_reason}</p>}
          <p className="m-0 text-sm"><strong>Regla de cierre:</strong> {action.closure_rule}</p>
          {action.missing.length > 0 && <p className="m-0 text-sm"><strong>Falta:</strong> {action.missing.map((item) => missingLabels[item]).join(", ")}</p>}
        </div>
      ) : <p className="muted-small m-0">Todos los pasos están cerrados.</p>}
    </section>
  );
}

function StepCard({ step, admin, canAdvance, busy, onAssign, onClose, onChange }: {
  step: PlanStep;
  admin: boolean;
  canAdvance: boolean;
  busy: boolean;
  onAssign: () => void;
  onClose: () => void;
  onChange: (change: PlanStepStatusInput) => void;
}) {
  const closed = isClosed(step);
  const status = statuses[step.status];
  const blockedReason = step.blocked_reason
    ?? (step.approval_blocked ? "Falta la aprobación de los requisitos en el portal del cliente." : null);

  async function withReason(title: string, confirmText: string, nextStatus: PlanStepStatus) {
    const reason = await askReason({ title, confirmText, minLength: 3, maxLength: 500 });
    if (reason) onChange({ status: nextStatus, reason });
  }

  return (
    <li className="grid min-w-0 gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-strong)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h5 className="m-0 min-w-0 font-semibold">{step.title}</h5>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className={`rounded-full border border-[var(--line)] px-2 py-0.5 font-semibold ${status.color}`}>{status.label}</span>
          <span className="px-1 py-0.5 text-[var(--muted)]">{step.required ? "Obligatorio" : "Opcional"}</span>
        </div>
      </div>
      <p className="muted-small m-0">{step.owner_name ?? "Sin responsable"} · <DueDate date={step.due_at} /></p>
      <p className="m-0 text-sm"><strong>Regla de cierre:</strong> {step.closure_rule}</p>
      {step.evidence && <p className="m-0 text-sm"><strong>Evidencia esperada:</strong> {step.evidence}</p>}
      {step.evidence_title && <p className="m-0 text-sm"><strong>Documento de evidencia:</strong> {step.evidence_title}</p>}
      {step.note && <p className="m-0 text-sm"><strong>Nota:</strong> {step.note}</p>}
      {blockedReason && <p className="m-0 text-sm"><strong>Bloqueo:</strong> {blockedReason}</p>}
      {step.exception_reason && <p className="m-0 text-sm"><strong>Motivo de omisión:</strong> {step.exception_reason}</p>}
      {(canAdvance || admin) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {canAdvance && (
            <>
              {step.status === "pending" && <button type="button" className="button button-ghost min-h-11"
                disabled={busy} onClick={() => onChange({ status: "in_progress" })}>Iniciar</button>}
              {step.status === "blocked" ? (
                <button type="button" className="button button-ghost min-h-11"
                  disabled={busy} onClick={() => onChange({ status: "in_progress" })}>Desbloquear</button>
              ) : (
                <button type="button" className="button button-ghost min-h-11"
                  disabled={busy} onClick={() => void withReason("¿Por qué se bloquea el paso?", "Bloquear", "blocked")}>Bloquear</button>
              )}
              <button type="button" className="button button-primary min-h-11" disabled={busy} onClick={onClose}>Cerrar paso</button>
            </>
          )}
          {admin && (closed ? (
            <button type="button" className="button button-ghost min-h-11"
              disabled={busy} onClick={() => void withReason("¿Por qué se reabre el paso?", "Reabrir", "pending")}>Reabrir</button>
          ) : (
            <>
              <button type="button" className="button button-ghost min-h-11" disabled={busy} onClick={onAssign}>Asignar</button>
              {!step.approval_blocked && <button type="button" className="button button-ghost min-h-11"
                disabled={busy} onClick={() => void withReason("¿Por qué se omite el paso?", "Omitir", "skipped")}>Omitir</button>}
            </>
          ))}
        </div>
      )}
    </li>
  );
}

export function PlanProyecto({ projectId, serviceId, userId, admin }: {
  projectId: number;
  serviceId: number | null;
  userId: number;
  admin: boolean;
}) {
  const cache = useQueryClient();
  const [dialog, setDialog] = useState<PlanDialog | null>(null);
  const queryKey = QK.projectPlan(projectId);
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getProjectPlan(projectId, signal) });

  function invalidateRelated() {
    return Promise.all([
      cache.invalidateQueries({ queryKey: QK.tracking(projectId) }),
      cache.invalidateQueries({ queryKey: QK.project(projectId), exact: true }),
    ]);
  }

  const mutation = useMutation({
    mutationFn: ({ action }: { action: () => Promise<ProjectPlanView>; success?: string }) => action(),
    onSuccess: async (view, { success }) => {
      await cache.cancelQueries({ queryKey, exact: true });
      cache.setQueryData(queryKey, view);
      if (success) void notifySuccess(success);
      await invalidateRelated();
    },
    onError: async (error) => {
      void notifyError("No se pudo actualizar el plan", error instanceof Error ? error.message : undefined);
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        await Promise.all([
          cache.invalidateQueries({ queryKey, exact: true }),
          invalidateRelated(),
          dialog?.kind === "open" ? cache.invalidateQueries({ queryKey: QK.workflowTemplates() }) : undefined,
        ]);
      }
    },
  });

  const busy = mutation.isPending || query.isError;
  const close = () => { if (!mutation.isPending) setDialog(null); };

  function run(action: () => Promise<ProjectPlanView>, success?: string) {
    if (busy) return Promise.resolve(undefined);
    return mutation.mutateAsync({ action, success }).catch(() => undefined);
  }

  async function open(templateId: number | null = null) {
    const result = await run(() => openPlanDraft(projectId, templateId));
    if (result?.draft) setDialog({ kind: "edit", draftId: result.draft.id });
  }

  function errorPanel() {
    return (
      <div className="state-panel grid min-w-0 gap-2 [overflow-wrap:anywhere]">
        <p className="m-0" role="alert">{query.error?.message ?? "No se pudo cargar el plan."}</p>
        <button type="button" className="button button-ghost min-h-11 justify-self-start"
          disabled={query.isFetching} onClick={() => void query.refetch()}>Reintentar</button>
      </div>
    );
  }

  if (query.isPending) return <div className="state-panel" role="status">Cargando plan…</div>;
  if (!query.data) return errorPanel();

  const view = query.data;
  const approved = view.approved;
  const canManage = admin && view.can_manage;
  const draft = canManage ? view.draft : null;
  const target = dialog?.kind === "assign" || dialog?.kind === "close"
    ? approved?.steps.find((step) => step.id === dialog.stepId)
    : undefined;
  const editableTarget = target && !isClosed(target) ? target : undefined;

  return (
    <article className="panel grid min-w-0 gap-4 [overflow-wrap:anywhere] max-sm:p-3 [&_.modal-header_.button-icon]:min-h-11 [&_.modal-header_.button-icon]:min-w-11">
      <div className="panel-head mb-0">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2"><ClipboardList size={18} className="shrink-0" aria-hidden="true" /> Plan del proyecto</h3>
          {approved && (
            <p className="muted-small pt-1">
              Revisión {approved.revision} aprobada · Formalidad {PLAN_FORMALITY_LABELS[approved.formality_level].toLowerCase()} · Fase {WORKFLOW_PHASE_LABELS[view.phase]}
            </p>
          )}
        </div>
        {canManage && (
          draft ? <button type="button" className="button button-ghost min-h-11" disabled={busy}
            onClick={() => setDialog({ kind: "edit", draftId: draft.id })}>
            <FilePenLine size={16} aria-hidden="true" /> Editar borrador
          </button> : <button type="button" className="button button-primary min-h-11" disabled={busy}
            onClick={() => approved ? void open() : setDialog({ kind: "open" })}>
            <Plus size={16} aria-hidden="true" /> {approved ? "Nueva revisión" : "Abrir borrador"}
          </button>
        )}
      </div>

      {query.isError && errorPanel()}
      {approved ? (
        <>
          <NextAction view={view} />
          {WORKFLOW_PHASES.map((phase) => {
            const steps = approved.steps.filter((step) => step.phase === phase);
            if (!steps.length) return null;
            return (
              <section key={phase} className="grid min-w-0 gap-2">
                <h4 className="m-0 font-semibold">{WORKFLOW_PHASE_LABELS[phase]}</h4>
                <ol className="m-0 grid min-w-0 list-none gap-2 p-0">
                  {steps.map((step) => (
                    <StepCard key={step.id} step={step} admin={canManage} busy={busy}
                      canAdvance={!isClosed(step) && !step.approval_blocked && (canManage || step.owner_user_id === userId)}
                      onAssign={() => setDialog({ kind: "assign", stepId: step.id })}
                      onClose={() => setDialog({ kind: "close", stepId: step.id })}
                      onChange={(change) => void run(() => changePlanStepStatus(projectId, step.id, change), "Paso actualizado")} />
                  ))}
                </ol>
              </section>
            );
          })}
        </>
      ) : <p className="empty-state m-0">Todavía no hay un plan aprobado.</p>}

      {canManage && !approved && !draft && dialog?.kind === "open" && (
        <AbrirBorradorPlan serviceId={serviceId} busy={busy} onClose={close} onOpen={(id) => void open(id)} />
      )}
      {draft && dialog?.kind === "edit" && dialog.draftId === draft.id && (
        <EditorPlanBorrador key={draft.id} draft={draft} approved={approved} busy={busy} onClose={close}
          onSave={(version, form) => run(() => savePlanDraft(projectId, {
            edit_version: version,
            formality_level: form.formality_level,
            steps: form.steps.map(({ stepId, evidence, ...step }) => ({ id: stepId, ...step, evidence: evidence || null })),
          }), "Borrador guardado")}
          onApprove={async (version) => {
            if (await run(() => approvePlanDraft(projectId, version), "Plan aprobado")) close();
          }}
          onDiscard={async () => {
            const current = cache.getQueryData<ProjectPlanView>(queryKey)?.draft;
            if (current?.id !== draft.id || current.edit_version !== draft.edit_version) {
              void notifyError("El borrador cambió", "Recarga el borrador para seguir.");
              return;
            }
            if (await run(() => discardPlanDraft(projectId), "Borrador descartado")) close();
          }} />
      )}
      {canManage && editableTarget && dialog?.kind === "assign" && (
        <AsignarPasoPlan key={editableTarget.id} projectId={projectId} step={editableTarget} busy={busy} onClose={close}
          onAssign={async (assignment) => {
            if (await run(() => assignPlanStep(projectId, editableTarget.id, assignment), "Asignación actualizada")) close();
          }} />
      )}
      {approved && editableTarget && !editableTarget.approval_blocked && dialog?.kind === "close" && (canManage || editableTarget.owner_user_id === userId) && (
        <CerrarPasoPlan key={editableTarget.id} projectId={projectId} step={editableTarget} busy={busy} onClose={close}
          needsDocument={approved.formality_level !== "basica" && editableTarget.required}
          onComplete={async (change) => {
            if (await run(() => changePlanStepStatus(projectId, editableTarget.id, change), "Paso cerrado")) close();
          }} />
      )}
    </article>
  );
}

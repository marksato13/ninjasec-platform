"use client";

import { ArrowDown, ArrowUp, Lock, Plus, Trash2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";

import { Modal } from "@/components/ui/modal";
import { confirmAction, confirmApprove, confirmDelete } from "@/lib/alerts";
import type { PlanStepInput, ProjectPlan, ProjectPlanView } from "@/lib/api/project-plan";
import { PLAN_FORMALITIES, PLAN_FORMALITY_LABELS, WORKFLOW_PHASES, WORKFLOW_PHASE_LABELS } from "@/lib/labels";
import { projectPlanDraftSchema, type ProjectPlanDraftValues } from "@/lib/validation";

type DraftProps = {
  draft: ProjectPlan;
  approved: ProjectPlan | null;
  busy: boolean;
  onSave: (editVersion: number, form: ProjectPlanDraftValues) => Promise<ProjectPlanView | undefined>;
  onApprove: (editVersion: number) => void;
  onDiscard: () => void;
  onClose: () => void;
};

const inputClass = "input min-h-11 min-w-0";
const iconClass = "button button-ghost button-icon min-h-11 min-w-11";

function draftValues(draft: ProjectPlan): ProjectPlanDraftValues {
  return {
    formality_level: draft.formality_level,
    steps: draft.steps.map(({ id, title, phase, required, closure_rule, evidence }) => ({
      stepId: id, title, phase, required, closure_rule, evidence,
    })),
  };
}

function sameStep(a: PlanStepInput, b: PlanStepInput) {
  return a.title === b.title && a.phase === b.phase && a.required === b.required
    && a.closure_rule === b.closure_rule && a.evidence === b.evidence;
}

export function EditorPlanBorrador({ draft, approved, busy, onSave, onApprove, onDiscard, onClose }: DraftProps) {
  const [editVersion, setEditVersion] = useState(draft.edit_version);
  const {
    control, register, reset, handleSubmit,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<ProjectPlanDraftValues>({
    resolver: zodResolver(projectPlanDraftSchema),
    defaultValues: draftValues(draft),
  });
  const { fields, append, remove, move } = useFieldArray({ control, name: "steps" });
  const steps = useWatch({ control, name: "steps" });
  const outOfOrder = steps.some((step, i) =>
    i > 0 && WORKFLOW_PHASES.indexOf(step.phase) < WORKFLOW_PHASES.indexOf(steps[i - 1].phase));
  const closed = approved?.steps.filter((step) => step.status === "done" || step.status === "skipped") ?? [];
  // El contrato no expone el origen del paso. La aprobación comprueba el vínculo real.
  const locked = draft.steps.filter((step) => closed.some((original) => sameStep(step, original)));
  const changedLocked = locked.some((step) => {
    const current = steps.find((item) => item.stepId === step.id);
    return !current || !sameStep(current, step);
  });
  const stale = editVersion !== draft.edit_version || changedLocked;
  const disabled = busy || isSubmitting;
  const hasRequired = steps.some((step) => step.required);

  function load(updated: ProjectPlan) {
    reset(draftValues(updated));
    setEditVersion(updated.edit_version);
  }

  async function close() {
    if (isSubmitting) return;
    if (isDirty && !await confirmAction({
      title: "¿Salir del editor?",
      text: "Se perderán los cambios sin guardar.",
      confirmText: "Salir",
    })) return;
    onClose();
  }

  const submit = handleSubmit(async (form) => {
    if (busy || stale || outOfOrder) return;
    if (!await confirmAction({ title: "¿Guardar el borrador?", text: "Los cambios quedarán listos para revisar.", confirmText: "Guardar" })) return;
    const updated = await onSave(editVersion, form);
    if (updated?.draft) load(updated.draft);
  });

  async function approve() {
    if (await confirmApprove({
      title: "¿Aprobar el plan?",
      text: "La fase del proyecto se calculará a partir del plan. Cuando avance de fase, el cliente recibirá un aviso en su seguimiento.",
    })) onApprove(editVersion);
  }

  async function discard() {
    if (await confirmDelete({
      title: "¿Descartar el borrador?",
      text: "Se perderán los cambios de esta revisión.",
      confirmText: "Descartar",
    })) onDiscard();
  }

  return (
    <Modal isOpen title={`Borrador · revisión ${draft.revision}`} onClose={() => void close()}>
      <form className="grid min-w-0 gap-4" onSubmit={submit}>
        <label className="form-field">
          <span className="form-label">Formalidad</span>
          <select className={inputClass} disabled={disabled} {...register("formality_level")}>
            {PLAN_FORMALITIES.map((level) => <option key={level} value={level}>{PLAN_FORMALITY_LABELS[level]}</option>)}
          </select>
        </label>

        <ol className="m-0 grid min-w-0 list-none gap-3 p-0">
          {fields.map((field, i) => {
            const protectedStep = locked.find((step) => step.id === field.stepId);
            const error = errors.steps?.[i];
            return (
              <li key={field.id} className="grid min-w-0 gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-strong)] p-3">
                {protectedStep ? (
                  <>
                    <p className="m-0 flex items-center gap-2 text-sm text-[var(--muted)]">
                      <Lock size={16} className="shrink-0" aria-hidden="true" /> Paso cerrado en el plan aprobado
                    </p>
                    <p className="m-0 font-semibold">{protectedStep.title}</p>
                    <p className="m-0 text-sm">{WORKFLOW_PHASE_LABELS[protectedStep.phase]} · {protectedStep.required ? "Obligatorio" : "Opcional"}</p>
                    <p className="m-0 text-sm">{protectedStep.closure_rule}</p>
                    {protectedStep.evidence && <p className="m-0 text-sm">{protectedStep.evidence}</p>}
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">Paso {i + 1}</span>
                      <div className="flex flex-wrap gap-1">
                        <button type="button" className={iconClass} aria-label={`Subir el paso ${i + 1}`}
                          disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button type="button" className={iconClass} aria-label={`Bajar el paso ${i + 1}`}
                          disabled={disabled || i === fields.length - 1} onClick={() => move(i, i + 1)}>
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                        <button type="button" className={iconClass} aria-label={`Quitar el paso ${i + 1}`}
                          disabled={disabled} onClick={() => remove(i)}>
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <label className="form-field">
                      <span className="form-label">Nombre</span>
                      <input className={inputClass} required maxLength={200} readOnly={disabled}
                        aria-invalid={!!error?.title} {...register(`steps.${i}.title`)} />
                      {error?.title && <span className="text-sm text-[var(--danger)]" role="alert">{error.title.message}</span>}
                    </label>
                    <label className="form-field">
                      <span className="form-label">Fase</span>
                      <select className={inputClass} disabled={disabled} {...register(`steps.${i}.phase`)}>
                        {WORKFLOW_PHASES.map((phase) => <option key={phase} value={phase}>{WORKFLOW_PHASE_LABELS[phase]}</option>)}
                      </select>
                    </label>
                    <label className="flex min-h-11 items-center gap-2">
                      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--primary)]" disabled={disabled}
                        {...register(`steps.${i}.required`)} />
                      Obligatorio
                    </label>
                    <label className="form-field">
                      <span className="form-label">Regla de cierre</span>
                      <textarea className={inputClass} rows={2} required maxLength={300} readOnly={disabled}
                        aria-invalid={!!error?.closure_rule} {...register(`steps.${i}.closure_rule`)} />
                      {error?.closure_rule && <span className="text-sm text-[var(--danger)]" role="alert">{error.closure_rule.message}</span>}
                    </label>
                    <label className="form-field">
                      <span className="form-label">Evidencia esperada (opcional)</span>
                      <textarea className={inputClass} rows={2} maxLength={300} readOnly={disabled}
                        {...register(`steps.${i}.evidence`)} />
                    </label>
                  </>
                )}
              </li>
            );
          })}
        </ol>
        <button type="button" className="button button-ghost min-h-11 justify-self-start"
          disabled={disabled || fields.length >= 80} onClick={() => append({
            title: "", phase: steps.at(-1)?.phase ?? WORKFLOW_PHASES[0], required: true, closure_rule: "", evidence: "",
          })}>
          <Plus size={16} aria-hidden="true" /> Añadir paso
        </button>
        {outOfOrder && <p className="m-0 text-sm text-[var(--warning)]" role="status">Ordena los pasos de Diagnóstico a Acompañamiento.</p>}
        {stale ? (
          <div className="grid gap-2">
            <p className="m-0 text-sm" role="status">El plan cambió. Recarga el borrador para seguir.</p>
            <button type="button" className="button button-ghost min-h-11 justify-self-start" disabled={disabled}
              onClick={() => load(draft)}>Recargar borrador</button>
          </div>
        ) : (!hasRequired || isDirty) && (
          <p className="muted-small m-0">
            {!hasRequired ? "Añade al menos un paso obligatorio para aprobar." : "Guarda los cambios para aprobar."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="button button-primary min-h-11" disabled={disabled || stale || outOfOrder || !isDirty}>Guardar</button>
          <button type="button" className="button button-success min-h-11" disabled={disabled || stale || outOfOrder || isDirty || !hasRequired}
            onClick={() => void approve()}>Aprobar</button>
          <button type="button" className="button button-danger min-h-11" disabled={disabled || editVersion !== draft.edit_version}
            onClick={() => void discard()}>Descartar</button>
        </div>
      </form>
    </Modal>
  );
}

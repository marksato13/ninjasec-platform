"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";

import { Modal } from "@/components/ui/modal";
import { notifySuccess } from "@/lib/alerts";
import {
  createWorkflowTemplate, getServices, updateWorkflowTemplate, type WorkflowFormality, type WorkflowTemplate,
} from "@/lib/api";
import { WORKFLOW_PHASE_LABELS, WORKFLOW_PHASES } from "@/lib/labels";
import { QK } from "@/lib/query-keys";
import { workflowFormSchema, type WorkflowFormValues } from "@/lib/validation";
import { ConMarca } from "@/components/ui/marca-icono";

export const formalityLabels: Record<WorkflowFormality, string> = {
  basica: "Básica",
  media: "Media",
  alta: "Alta",
};

const iconButton = "button button-ghost button-icon !min-h-11 !w-11";

export function WorkflowDetails({ template, serviceName, onClose }: {
  template: WorkflowTemplate;
  serviceName: string;
  onClose: () => void;
}) {
  return (
    <Modal isOpen title={`${template.name} · v${template.version}`} onClose={onClose}>
      <div className="grid gap-3 text-sm [overflow-wrap:anywhere]">
        <div className="muted-small">{formalityLabels[template.formality]} · <ConMarca nombre={serviceName} size={13} /></div>
        {template.summary && <p className="whitespace-pre-wrap">{template.summary}</p>}
        <h4 className="font-semibold">Pasos</h4>
        {template.steps.length === 0 ? <p className="muted-small">Sin pasos.</p> : (
          <ol className="m-0 grid list-none gap-2 p-0">
            {template.steps.map((step) => (
              <li className="min-w-0 rounded-xl border border-[var(--line)] p-3" key={step.id}>
                <h5 className="font-semibold">{step.position}. {step.title}</h5>
                <p className="muted-small">{WORKFLOW_PHASE_LABELS[step.phase]} · {step.code} · {step.required ? "Obligatorio" : "Opcional"}</p>
                <p className="mt-2 whitespace-pre-wrap"><strong>Regla de cierre</strong> · {step.closure_rule}</p>
                {step.evidence && <p className="whitespace-pre-wrap"><strong>Evidencia</strong> · {step.evidence}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Modal>
  );
}

export function WorkflowEditor({ template, onClose }: { template?: WorkflowTemplate; onClose: () => void }) {
  const client = useQueryClient();
  const services = useQuery({ queryKey: QK.services(), queryFn: getServices });
  const { register, control, handleSubmit, formState: { errors } } = useForm<WorkflowFormValues>({
    resolver: zodResolver(workflowFormSchema),
    defaultValues: {
      code: template?.code ?? "",
      name: template?.name ?? "",
      summary: template?.summary ?? "",
      formality: template?.formality ?? "basica",
      service_id: template?.service_id == null ? "" : String(template.service_id),
      steps: template?.steps.map(({ code, title, phase, required, closure_rule, evidence }) =>
        ({ code, title, phase, required, closure_rule, evidence: evidence ?? "" })) ?? [],
    },
  });
  const { fields, append, move, remove } = useFieldArray({ control, name: "steps" });
  const steps = useWatch({ control, name: "steps" });
  const codes = steps.map((step) => step.code).filter(Boolean);
  const hasDuplicates = new Set(codes).size !== codes.length;
  const wrongOrder = steps.some((step, index) =>
    index > 0 && WORKFLOW_PHASES.indexOf(step.phase) < WORKFLOW_PHASES.indexOf(steps[index - 1].phase));
  const currentService = template?.service_id;
  const save = useMutation({
    mutationFn: ({ code, ...values }: WorkflowFormValues) => {
      const data = {
        ...values,
        summary: values.summary || null,
        service_id: values.service_id ? Number(values.service_id) : null,
        steps: values.steps.map((step) => ({ ...step, evidence: step.evidence || null })),
      };
      return template ? updateWorkflowTemplate(template.id, data) : createWorkflowTemplate({ ...data, code });
    },
    onSuccess: () => {
      notifySuccess(template ? "Borrador guardado" : "Borrador creado");
      onClose();
      return client.invalidateQueries({ queryKey: QK.workflowTemplates() });
    },
  });
  const close = () => { if (!save.isPending) onClose(); };

  return (
    <Modal isOpen title={template ? `Editar procedimiento · v${template.version}` : "Nuevo procedimiento"} onClose={close}>
      <form className="entity-form" onSubmit={handleSubmit((values) => {
        if (!hasDuplicates && !wrongOrder && !save.isPending) save.mutate(values);
      })}>
        <fieldset disabled={save.isPending} className="grid min-w-0 grid-cols-1 gap-3">
          {template ? <p className="muted-small [overflow-wrap:anywhere]">{template.code}</p> : (
            <label>Código
              <input className="min-h-11" required maxLength={40} placeholder="revision-inicial" {...register("code")} />
              {errors.code && <span className="form-error" role="alert">{errors.code.message}</span>}
            </label>
          )}
          <label>Nombre
            <input className="min-h-11" required maxLength={160} {...register("name")} />
            {errors.name && <span className="form-error" role="alert">{errors.name.message}</span>}
          </label>
          <label>Resumen<textarea rows={2} maxLength={300} {...register("summary")} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>Formalidad
              <select className="min-h-11 min-w-0" {...register("formality")}>
                {Object.entries(formalityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>Servicio
              <Controller control={control} name="service_id" render={({ field }) => (
                <select className="min-h-11 min-w-0" {...field}>
                  <option value="">Sin servicio</option>
                  {currentService != null && !services.data?.some((service) => service.id === currentService) && (
                    <option value={currentService}>Servicio #{currentService}</option>
                  )}
                  {services.data?.map((service) => <option key={service.id} value={service.id}>{service.title}</option>)}
                </select>
              )} />
              {services.isLoading ? <span className="muted-small" role="status">Cargando servicios…</span>
                : services.isError ? <span className="form-error" role="alert">No se pudieron cargar los servicios.</span>
                : !services.data?.length ? <span className="muted-small">Sin servicios disponibles.</span> : null}
            </label>
          </div>

          <h4 className="font-semibold">Pasos</h4>
          {fields.length === 0 && <p className="muted-small">Sin pasos.</p>}
          <ol className="m-0 grid min-w-0 list-none gap-3 p-0">
            {fields.map((field, index) => {
              const stepErrors = errors.steps?.[index];
              return (
                <li key={field.id} className="min-w-0 rounded-xl border border-[var(--line)] p-3">
                  <fieldset className="grid min-w-0 grid-cols-1 gap-3">
                    <legend className="px-1 text-sm font-semibold">Paso {index + 1}</legend>
                    <div className="panel-actions">
                      <button className={iconButton} type="button" aria-label={`Subir paso ${index + 1}`} disabled={index === 0} onClick={() => move(index, index - 1)}>
                        <ArrowUp size={16} aria-hidden="true" />
                      </button>
                      <button className={iconButton} type="button" aria-label={`Bajar paso ${index + 1}`} disabled={index === fields.length - 1} onClick={() => move(index, index + 1)}>
                        <ArrowDown size={16} aria-hidden="true" />
                      </button>
                      <button className={iconButton} type="button" aria-label={`Quitar paso ${index + 1}`} onClick={() => remove(index)}>
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                    <label>Título
                      <input className="min-h-11" required maxLength={200} {...register(`steps.${index}.title`)} />
                      {stepErrors?.title && <span className="form-error" role="alert">{stepErrors.title.message}</span>}
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label>Código
                        <input className="min-h-11" required maxLength={40} {...register(`steps.${index}.code`)} />
                        {stepErrors?.code && <span className="form-error" role="alert">{stepErrors.code.message}</span>}
                      </label>
                      <label>Fase
                        <select className="min-h-11 min-w-0" {...register(`steps.${index}.phase`)}>
                          {WORKFLOW_PHASES.map((phase) => <option key={phase} value={phase}>{WORKFLOW_PHASE_LABELS[phase]}</option>)}
                        </select>
                      </label>
                    </div>
                    <label className="!flex min-h-11 items-center gap-2">
                      <input type="checkbox" className="!w-auto" {...register(`steps.${index}.required`)} /> Obligatorio
                    </label>
                    <label>Regla de cierre
                      <textarea rows={2} required maxLength={300} {...register(`steps.${index}.closure_rule`)} />
                      {stepErrors?.closure_rule && <span className="form-error" role="alert">{stepErrors.closure_rule.message}</span>}
                    </label>
                    <label>Evidencia<textarea rows={2} maxLength={300} {...register(`steps.${index}.evidence`)} /></label>
                  </fieldset>
                </li>
              );
            })}
          </ol>
          <div className="panel-actions">
            <button className="button button-secondary !min-h-11" type="button" disabled={fields.length >= 60} onClick={() => append({
              code: "", title: "", phase: steps.at(-1)?.phase ?? WORKFLOW_PHASES[0], required: true, closure_rule: "", evidence: "",
            }, { focusName: `steps.${fields.length}.title` })}>
              <Plus size={16} aria-hidden="true" /> Añadir paso
            </button>
          </div>
          {wrongOrder && <p className="form-error" role="alert">Ordena los pasos según las fases.</p>}
          {hasDuplicates && <p className="form-error" role="alert">Hay códigos de paso repetidos.</p>}
        </fieldset>
        {save.isError && <p className="form-error" role="alert">{save.error.message}</p>}
        <div className="panel-actions">
          <button className="button button-primary !min-h-11" type="submit" disabled={save.isPending || hasDuplicates || wrongOrder}>
            {save.isPending ? "Guardando…" : "Guardar"}
          </button>
          <button className="button button-ghost !min-h-11" type="button" disabled={save.isPending} onClick={close}>Cancelar</button>
        </div>
      </form>
    </Modal>
  );
}

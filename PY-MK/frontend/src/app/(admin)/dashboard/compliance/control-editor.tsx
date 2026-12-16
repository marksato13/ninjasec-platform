import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { updateControlStatus, type ControlStatus, type ControlUpdate } from "@/lib/api/compliance";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { applicability, controlChanges, controlSchema, statuses, type ControlDraft } from "./controls";
import styles from "./compliance.module.css";

type EditorProps = {
  clientId: number;
  control: ControlStatus;
  onClose: () => void;
};

export function ControlEditor({ clientId, control, onClose }: EditorProps) {
  const queryClient = useQueryClient();
  const form = useForm<ControlDraft>({
    resolver: zodResolver(controlSchema),
    defaultValues: {
      applicability: control.applicability,
      implementation_status: control.implementation_status,
      maturity_level: control.maturity_level,
      justification: control.justification ?? "",
    },
  });
  const excluded = useWatch({ control: form.control, name: "applicability" }) === "not_applicable";
  const { errors, isDirty } = form.formState;
  const mutation = useMutation({
    mutationFn: (changes: ControlUpdate) => updateControlStatus(clientId, control.control_id, changes),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: QK.complianceSoa(clientId), exact: true });
      onClose();
      notifySuccess(`Control ${control.code} actualizado`);
    },
    onError: error => {
      const status = error instanceof ApiError ? error.status : undefined;
      const reason = status === 403 ? "Ya no tienes permiso para editar este control."
        : status === 404 ? "El cliente o el control ya no está disponible."
        : status === 422 ? "Revisa la justificación, el estado y el nivel de madurez."
        : "Revisa tu conexión y vuelve a intentarlo. Tus cambios siguen en el formulario.";
      notifyError(`No se pudo guardar ${control.code}`, reason);
    },
  });

  const submit = form.handleSubmit(draft => {
    if (mutation.isPending) return;
    const changes = controlChanges(control, draft);
    if (Object.keys(changes).length) mutation.mutate(changes);
    else onClose();
  });

  return (
    <form id="control-editor" className={styles.editor} onSubmit={submit} aria-label={`Editar ${control.code}`} noValidate>
      <fieldset className="form-grid form-grid--3" disabled={mutation.isPending}>
        <label className="form-field">
          <span className="form-label">Aplicabilidad</span>
          <select className="input" autoFocus {...form.register("applicability")}>
            {Object.entries(applicability).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="form-field">
          <span className="form-label">Estado de implementación</span>
          <select className="input" disabled={excluded} {...form.register("implementation_status")}>
            {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="form-field">
          <span className="form-label">Nivel de madurez (0 a 5)</span>
          <select className="input" disabled={excluded} {...form.register("maturity_level", { valueAsNumber: true })}>
            {[0, 1, 2, 3, 4, 5].map(level => <option key={level} value={level}>{level}</option>)}
          </select>
        </label>
        <label className={`form-field ${styles.justification}`}>
          <span className="form-label">Justificación {excluded ? "(obligatoria)" : "(opcional)"}</span>
          <textarea className="input" rows={2} required={excluded} aria-invalid={!!errors.justification}
            aria-describedby={errors.justification ? "justification-error" : undefined}
            {...form.register("justification")} />
          {errors.justification && <span id="justification-error" className="form-error" role="alert">{errors.justification.message}</span>}
        </label>
      </fieldset>
      <footer>
        <Button variant="ghost" disabled={mutation.isPending} onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={mutation.isPending} disabled={!isDirty}>
          {mutation.isPending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </footer>
    </form>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";

import { notifyError, notifySuccess } from "@/lib/alerts";
import {
  type AlertThresholds,
  alertThresholdsSchema,
  getAlertThresholds,
  updateAlertThresholds,
} from "@/lib/api/alerts";
import { getStoredUser } from "@/lib/auth";
import { QK } from "@/lib/query-keys";

const fields = [
  {
    name: "overdue_days",
    label: "Tickets vencidos",
    help: "Al consultar las alertas, se avisa si un ticket abierto o en curso supera este plazo desde su apertura.",
  },
  {
    name: "no_review_days",
    label: "Equipos sin revisión",
    help: "En la próxima actualización de estados, los equipos quedan pendientes de revisión si su integración no registra una revisión en este plazo. Se excluyen equipos retirados o inactivos.",
  },
] as const;

export function AlertThresholdSettings({ userId }: { userId: number }) {
  const client = useQueryClient();
  const queryKey = QK.alertThresholds(userId);
  const thresholds = useQuery({
    queryKey,
    queryFn: getAlertThresholds,
    retry: false,
    staleTime: 0,
    refetchOnReconnect: false,
  });
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm<AlertThresholds>({
    resolver: zodResolver(alertThresholdsSchema),
    values: thresholds.data,
  });

  // Al volver a la pestaña, respetar un guardado que todavía está en curso.
  const saving = useIsMutating({ mutationKey: queryKey }) > 0;
  const save = useMutation({
    mutationKey: queryKey,
    mutationFn: updateAlertThresholds,
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey });
      if (getStoredUser()?.id !== userId) return;
      client.setQueryData(queryKey, saved);
      reset(saved);
      void client.invalidateQueries({ queryKey: QK.allAlerts() });
      notifySuccess("Umbrales de alerta guardados");
    },
    onError: () => {
      if (getStoredUser()?.id === userId) {
        notifyError("No se pudo guardar", "Revisa los plazos y vuelve a intentarlo.");
      }
    },
  });

  if (thresholds.isFetching || thresholds.isPending) {
    return <p role="status">Cargando umbrales de alerta…</p>;
  }
  if (thresholds.isError) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="form-error" role="alert">No se pudieron cargar los umbrales de alerta.</p>
        <button className="button button-ghost" type="button" onClick={() => thresholds.refetch()}>
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <form
      className="entity-form"
      noValidate
      onSubmit={handleSubmit((values) => {
        if (!isDirty || client.isMutating({ mutationKey: queryKey }) || getStoredUser()?.id !== userId) return;
        save.mutate(values);
      })}
    >
      <p className="m-0 text-sm">Ingresa de 1 a 3650 días enteros para cada plazo.</p>
      {fields.map(({ name, label, help }) => (
        <div key={name} className="grid items-start gap-3 border-t border-[var(--line)] pt-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-6">
          <div>
            <label className="font-semibold" htmlFor={name}>{label}</label>
            <p className="mb-0 mt-1 max-w-[68ch] text-sm leading-relaxed text-[var(--muted)]" id={name + "-help"}>
              {help}
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <input
                className="!w-28 text-right tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
                type="number" inputMode="numeric" min={1} max={3650} step={1} required
                id={name}
                aria-invalid={!!errors[name]}
                aria-describedby={name + "-help" + (errors[name] ? " " + name + "-error" : "")}
                readOnly={saving}
                {...register(name, { setValueAs: (value) => /^\d+$/.test(value) ? Number(value) : NaN })}
              />
              <span className="text-sm">días</span>
            </div>
            {errors[name] && (
              <p className="mb-0 mt-1 max-w-[22ch] text-sm text-[var(--danger)]" role="alert" id={name + "-error"}>
                {errors[name].message}
              </p>
            )}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-4">
        <button type="button" className="button button-ghost" disabled={!isDirty || saving} onClick={() => reset()}>
          Descartar cambios
        </button>
        <button type="submit" className="button button-primary" disabled={!isDirty || saving} aria-busy={saving}>
          {saving ? "Guardando…" : "Guardar umbrales"}
        </button>
      </div>
    </form>
  );
}

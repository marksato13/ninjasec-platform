"use client";

import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { notifySuccess } from "@/lib/alerts";
import { getReviewPolicy, reviewPolicy, updateReviewPolicy, type ReviewPolicy } from "@/lib/api/quote-policy";
import { QK } from "@/lib/query-keys";

import styles from "./queue.module.css";

const currencies = [["PEN", "Soles"], ["USD", "Dólares"]] as const;

export function ReviewSettings({ viewerId }: { viewerId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={16} aria-hidden="true" /> Topes de revisión
      </Button>
      {open && <PolicyDialog viewerId={viewerId} close={() => setOpen(false)} />}
    </>
  );
}

export function PolicyDialog({ viewerId, close }: { viewerId: number; close: () => void }) {
  const client = useQueryClient();
  const policy = useQuery({
    queryKey: [...QK.quotes(), "review-policy", viewerId],
    queryFn: ({ signal }) => getReviewPolicy(signal),
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const save = useMutation({
    mutationFn: updateReviewPolicy,
    onSuccess: async () => {
      close();
      await client.invalidateQueries({ queryKey: QK.quotes() });
      notifySuccess("Topes de revisión guardados");
    },
  });

  return (
    <Modal isOpen title="Topes de revisión" onClose={() => { if (!save.isPending) close(); }}>
      {policy.isFetching || policy.isPending ? (
        <p role="status">Consultando topes vigentes…</p>
      ) : policy.isError || !policy.data ? (
        <div role="alert" className="entity-form">
          <p>No se pudieron consultar los topes de revisión.</p>
          <Button variant="secondary" onClick={() => policy.refetch()}>Reintentar</Button>
        </div>
      ) : (
        <PolicyForm initial={policy.data} close={close} busy={save.isPending} failed={save.isError}
          submit={data => { if (policy.isSuccess && !policy.isFetching && !save.isPending) save.mutate(data); }} />
      )}
    </Modal>
  );
}

function PolicyForm({ initial, close, busy, failed, submit }: {
  initial: ReviewPolicy; close: () => void; busy: boolean; failed: boolean; submit: (data: ReviewPolicy) => void;
}) {
  const { control, handleSubmit, formState: { isDirty } } = useForm<ReviewPolicy>({
    resolver: zodResolver(reviewPolicy),
    defaultValues: initial,
  });
  return (
    <form className="entity-form" noValidate onSubmit={handleSubmit(data => { if (isDirty) submit(data); })}>
      <p className={styles.explanation}>
        Si el total con IGV supera el tope de su moneda, gerencia debe autorizar el envío.
        La persona que la creó y quien hizo la última edición no pueden autorizarla.
        Cambiar un tope reinicia la revisión de los borradores en esa moneda.
      </p>
      {currencies.map(([currency, name]) => (
        <Controller key={currency} control={control} name={currency} render={({ field, fieldState }) => {
          const active = field.value !== null;
          return (
            <fieldset className={styles.limit} disabled={busy}>
              <legend>{name} ({currency})</legend>
              <label className={styles.toggle}>
                <input type="checkbox" checked={active} aria-label={`Activar tope en ${currency}`}
                  onChange={event => field.onChange(event.target.checked ? initial[currency] ?? "" : null)} />
                {active ? "Tope activo" : "Sin tope"}
              </label>
              {active && (
                <label className="form-field">
                  Importe en {currency}
                  <input {...field} value={field.value ?? ""} required type="text" inputMode="decimal"
                    aria-invalid={!!fieldState.error} aria-describedby={fieldState.error ? `error-${currency}` : undefined} />
                  {fieldState.error && (
                    <span id={`error-${currency}`} className="form-error" role="alert">
                      Ingresa de 0,01 a 9999999999,99, sin separadores de miles y con hasta dos decimales.
                    </span>
                  )}
                </label>
              )}
            </fieldset>
          );
        }} />
      ))}
      {failed && <p role="alert" className="form-error">No se pudieron guardar los topes. Revisa los importes y vuelve a intentarlo.</p>}
      <div className="panel-actions">
        <Button variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
        <Button type="submit" disabled={!isDirty} loading={busy}>{busy ? "Guardando…" : "Guardar topes"}</Button>
      </div>
    </form>
  );
}

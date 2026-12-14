import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { useCommercialAccess } from "@/components/commercial/access";
import { Button } from "@/components/ui/button";
import { DateLabel } from "@/components/ui/date-label";
import { Modal } from "@/components/ui/modal";
import { confirmDelete, notifyError, notifySuccess } from "@/lib/alerts";
import { convertLead, createLead, deleteLead, updateLead, type LeadItem } from "@/lib/api";
import { utcMillis } from "@/lib/dashboard-filters";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";

import { canConvert, stageOf } from "./pipeline";

const fields = [
  ["contact_name", "Nombre del contacto", 150], ["email", "Correo electrónico", 254],
  ["company_name", "Empresa", 150], ["phone", "Teléfono", 50],
  ["interest_area", "Área de interés", 120], ["source", "Origen", 80], ["message", "Mensaje o notas", 1000],
] as const;
const sources = new Map([
  ["website", "Sitio web"], ["referral", "Referido"], ["linkedin", "LinkedIn"], ["email", "Correo"],
  ["event", "Evento o feria"], ["google_ads", "Google Ads"], ["cold_outreach", "Contacto en frío"], ["other", "Otro"],
]);
const schema = z.object({
  contact_name: z.string().trim().min(2, "Escribe al menos dos caracteres.").max(150),
  email: z.string().trim().email("Escribe un correo válido.").max(254),
  company_name: z.string().trim().max(150), phone: z.string().trim().max(50),
  interest_area: z.string().trim().max(120), source: z.string().trim().max(80), message: z.string().trim().max(1000),
});

export function LeadDetail({ lead, onClose }: { lead?: LeadItem; onClose: () => void }) {
  const { viewer, canWrite, canRead } = useCommercialAccess();
  const edit = canWrite("leads");
  const allowDelete = edit && viewer.role === "super_admin";
  const allowConvert = edit && canWrite("clients") && !!lead && canConvert(lead);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, formState: { errors, isDirty } } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: Object.fromEntries(fields.map(([key]) => [key, lead?.[key] ?? ""])),
  });
  if (!edit && !lead) return null;
  const created = lead?.created_at ? utcMillis(lead.created_at) : NaN;

  async function run(action: () => Promise<void>) {
    if (!edit || busy) return;
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: QK.leads() });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        await queryClient.invalidateQueries({ queryKey: QK.leads() });
      }
      notifyError("No se pudo completar la acción", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  const save = handleSubmit(data => run(async () => {
    if (lead) await updateLead(lead.id, data);
    else await createLead(data);
    notifySuccess(lead ? "Cambios guardados" : "Posible cliente registrado", data.company_name || data.contact_name);
  }));

  async function remove() {
    if (!lead || !allowDelete || busy) return;
    const confirmed = await confirmDelete({
      title: `¿Eliminar a ${lead.company_name || lead.contact_name}?`,
      text: "Esta acción no se puede deshacer.",
    });
    if (confirmed) await run(async () => {
      await deleteLead(lead.id);
      notifySuccess("Posible cliente eliminado");
    });
  }

  function convert() {
    if (!lead || !allowConvert || isDirty) return;
    return run(async () => {
      const result = await convertLead(lead.id);
      await queryClient.invalidateQueries({ queryKey: QK.clients() });
      notifySuccess("Cliente creado", `${result.company_name} se agregó al directorio`);
    });
  }

  return (
    <Modal isOpen title={lead ? (lead.company_name || lead.contact_name) : "Nuevo posible cliente"}
      onClose={() => { if (!busy) onClose(); }}>
      <form className="entity-form" onSubmit={save} noValidate>
        {lead && <div className="card-meta">
          <div><span className="card-label">Etapa</span>{stageOf(lead)?.label || lead.status}</div>
          <div><span className="card-label">Registro</span>
            <DateLabel value={Number.isFinite(created) ? new Date(created).toISOString() : null} />
          </div>
        </div>}
        {edit ? (
          <fieldset className="entity-form min-w-0" disabled={busy}>
            {fields.map(([key, label, maxLength]) => (
              <label key={key} className="form-field">
                {label}{(key === "contact_name" || key === "email") && " (obligatorio)"}
                {key === "source" ? (
                  <select {...register(key)}>
                    <option value="">Sin especificar</option>
                    {[...sources].map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                    {lead?.source && !sources.has(lead.source) && <option value={lead.source}>{lead.source}</option>}
                  </select>
                ) : key === "message" ? (
                  <textarea {...register(key)} maxLength={maxLength} rows={3} />
                ) : (
                  <input {...register(key)} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                    maxLength={maxLength} aria-invalid={!!errors[key]} />
                )}
                {errors[key] && <span className="form-error" role="alert">{errors[key].message}</span>}
              </label>
            ))}
          </fieldset>
        ) : lead && (
          <dl className="card-meta">
            {fields.map(([key, label]) => (
              <div key={key} className={key === "message" ? "col-span-2" : ""}>
                <dt className="card-label">{label}</dt>
                <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {(key === "source" && lead.source && sources.get(lead.source)) || lead[key] || "Sin registrar"}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {allowConvert && isDirty && <p className="muted-small">Guarda los cambios antes de convertir.</p>}
        <div className="panel-actions">
          {edit && <Button type="submit" disabled={busy || (!!lead && !isDirty)}>
            {lead ? "Guardar cambios" : "Registrar posible cliente"}
          </Button>}
          {allowConvert && <Button variant="secondary" disabled={busy || isDirty} onClick={convert}>Convertir a cliente</Button>}
          {lead?.converted_client_id && canRead("clients") ? (
            <Link className="button button-secondary" href={`/dashboard/clients/${lead.converted_client_id}`}>Ver cliente</Link>
          ) : null}
          {lead && allowDelete && <Button variant="danger" disabled={busy} onClick={remove}>Eliminar</Button>}
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cerrar</Button>
        </div>
      </form>
    </Modal>
  );
}

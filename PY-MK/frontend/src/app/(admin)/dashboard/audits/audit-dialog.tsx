"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { getClients, getUsers } from "@/lib/api";
import { createAudit, type AuditCreate } from "@/lib/api/audits";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { auditSchema, auditTypes, frameworks } from "./model";

type FormValues = z.input<typeof auditSchema>;

export function AuditDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const clients = useQuery({ queryKey: QK.clients(), queryFn: getClients });
  const users = useQuery({ queryKey: QK.users(), queryFn: getUsers });
  const auditors = users.data?.filter(user => user.is_active &&
    ["admin", "super_admin", "collaborator"].includes(user.role_code)) ?? [];
  const { register, handleSubmit, setError, formState: { errors } } = useForm<FormValues, unknown, AuditCreate>({
    resolver: zodResolver(auditSchema),
    defaultValues: { framework: "cobit_2019", audit_type: "internal" },
  });
  const save = useMutation({
    mutationFn: createAudit,
    onSuccess: (audit) => {
      onCreated();
      void notifySuccess("Encargo creado", audit.code);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 422 && /independencia|responsable operativo/i.test(error.message)) {
        setError("lead_auditor_id", {
          message: "El auditor participa en un proyecto del cliente. Elige a otra persona para cumplir la regla de independencia de ISO 19011.",
        }, { shouldFocus: true });
      } else if (error instanceof ApiError && error.status === 404) {
        void notifyError("Cliente o auditor no disponible", "Vuelve a seleccionar el cliente y el auditor líder.");
        void clients.refetch();
        void users.refetch();
      } else if (error instanceof ApiError && error.status === 422) {
        void notifyError("Revisa los datos del encargo", "Verifica el marco, el tipo y las fechas antes de volver a crear el encargo.");
      } else {
        void notifyError("No se pudo crear el encargo", "Comprueba tu acceso y vuelve a intentarlo.");
      }
    },
  });

  const failed = clients.isError || users.isError;
  const ready = clients.isSuccess && users.isSuccess && clients.data.length > 0 && auditors.length > 0;

  function submit(data: AuditCreate) {
    if (!ready || save.isPending) return;
    if (!clients.data.some(client => client.id === data.client_id)) {
      setError("client_id", { message: "Selecciona un cliente disponible." }, { shouldFocus: true });
    } else if (!auditors.some(auditor => auditor.id === data.lead_auditor_id)) {
      setError("lead_auditor_id", { message: "Selecciona un auditor activo." }, { shouldFocus: true });
    } else {
      save.mutate(data);
    }
  }

  function field(name: keyof FormValues) {
    return { ...register(name), className: "input", "aria-invalid": !!errors[name] };
  }

  function error(name: keyof FormValues) {
    return errors[name] && <span className="form-error" role="alert">{errors[name].message}</span>;
  }

  return (
    <Modal isOpen size="advanced" title="Nuevo encargo de auditoría" onClose={() => !save.isPending && onClose()}
      footer={<>
        <Button variant="ghost" disabled={save.isPending} onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="new-audit" disabled={!ready} loading={save.isPending}>Crear encargo</Button>
      </>}>
      {failed ? (
        <div className="panel-actions items-center" role="alert">
          No se pudo cargar la lista de {clients.isError ? "clientes" : "auditores"}.
          <Button variant="secondary" onClick={() => {
            if (clients.isError) void clients.refetch();
            if (users.isError) void users.refetch();
          }}>Reintentar</Button>
        </div>
      ) : clients.isPending || users.isPending ? <Skeleton label="Cargando clientes y auditores" />
      : !ready ? <p role="status">{!clients.data.length
        ? "Necesitas un cliente disponible para crear el encargo."
        : "Necesitas un auditor activo del equipo para crear el encargo."}</p>
      : (
        <form id="new-audit" className="form-grid" noValidate onSubmit={handleSubmit(submit)}>
          <div className="form-grid form-grid--2 items-start">
            <label className="form-field">Cliente
              <select {...field("client_id")} required>
                <option value="">Selecciona un cliente</option>
                {clients.data.map(client => <option key={client.id} value={client.id}>{client.company_name}</option>)}
              </select>
              {error("client_id")}
            </label>
            <label className="form-field">Tipo de auditoría
              <select {...field("audit_type")} required>
                {Object.entries(auditTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {error("audit_type")}
            </label>
          </div>
          <label className="form-field">Título del encargo
            <input {...field("title")} required maxLength={200} placeholder="Auditoría de gestión de accesos" />
            {error("title")}
          </label>
          <div className="form-grid form-grid--2 items-start">
            <label className="form-field">Objetivo (opcional)
              <textarea {...field("objective")} rows={3} placeholder="¿Qué se busca comprobar?" />
            </label>
            <label className="form-field">Alcance (opcional)
              <textarea {...field("scope")} rows={3} placeholder="Procesos, sistemas y periodo por revisar" />
            </label>
            <label className="form-field">Marco de referencia
              <select {...field("framework")} required>
                {Object.entries(frameworks).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {error("framework")}
              <span className="form-hint">El marco define los criterios de auditoría del plan.</span>
            </label>
            <label className="form-field">Auditor líder
              <select {...field("lead_auditor_id")} required>
                <option value="">Selecciona a alguien del equipo</option>
                {auditors.map(user => <option key={user.id} value={user.id}>{user.full_name} (#{user.id})</option>)}
              </select>
              {error("lead_auditor_id")}
              <span className="form-hint">Debe ser independiente de los proyectos del cliente.</span>
            </label>
            <label className="form-field">Inicio previsto (opcional)
              <input {...field("planned_start")} type="date" />
              {error("planned_start")}
            </label>
            <label className="form-field">Fin previsto (opcional)
              <input {...field("planned_end")} type="date" />
              {error("planned_end")}
            </label>
          </div>
        </form>
      )}
    </Modal>
  );
}

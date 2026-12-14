"use client";

import { ProjectVisibility } from "@/components/proyectos/project-visibility";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";

import {
  type AreaItem, clasificarPorLinea, getLineas, getProject, type ProductItem, type ProjectItem, type ProjectTypeItem,
  type ServiceItem, updateProject,
} from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser } from "@/lib/auth";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { QK } from "@/lib/query-keys";
import { projectEditFormSchema, type ProjectEditFormValues } from "@/lib/validation";

import { ESTADOS_PROYECTO } from "./tarjeta-proyecto";

type Props = {
  proyecto: ProjectItem;
  areas: AreaItem[];
  tipos: ProjectTypeItem[];
  servicios: ServiceItem[];
  productos: ProductItem[];
  onGuardado: (p: ProjectItem) => void;
  onCancelar: () => void;
};

const texto = (n?: number | null) => (n ? String(n) : "");
const id = (v?: string) => (v ? Number(v) : null);

export function EditarProyecto({ proyecto: p, areas, tipos, servicios, productos, onGuardado, onCancelar }: Props) {
  const superAdmin = getStoredUser()?.role === "super_admin";
  const canViewBudget = useMiAcceso().tienePermiso("projects.view_budget");
  const lineas = useQuery({ queryKey: QK.businessLines(), queryFn: getLineas, enabled: superAdmin });
  const [summary, setSummary] = useState(p.admin_summary ?? null);
  const [linea, setLinea] = useState(texto(p.line_id));
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ProjectEditFormValues>({
    resolver: zodResolver(projectEditFormSchema),
    defaultValues: {
      name: p.name,
      status: ESTADOS_PROYECTO.find((x) => x.value === p.status)?.value ?? "planning",
      description: p.description ?? "",
      startDate: p.start_date ?? "",
      endDate: p.end_date ?? "",
      budgetLabel: p.budget_label ?? "",
      projectTypeId: texto(p.project_type_id),
      areaId: texto(p.area_id),
      serviceId: texto(p.service_id),
      productId: texto(p.product_id),
    },
  });
  const primerError = Object.values(errors)[0]?.message;

  async function guardar(v: ProjectEditFormValues) {
    let final: ProjectItem;
    try {
      final = await updateProject(p.id, {
        ...(superAdmin && summary !== (p.admin_summary ?? null) ? { admin_summary: summary } : {}),
        name: v.name, status: v.status, description: v.description?.trim() || null,
        start_date: v.startDate || null, end_date: v.endDate || null,
        ...(canViewBudget ? { budget_label: v.budgetLabel?.trim() || null } : {}),
        project_type_id: id(v.projectTypeId), area_id: id(v.areaId), service_id: id(v.serviceId), product_id: id(v.productId),
      });
    } catch (e) {
      notifyError("No se pudo guardar", e instanceof Error ? e.message : undefined);
      return;
    }
    if (superAdmin && linea !== texto(p.line_id)) {
      try {
        await clasificarPorLinea("project", p.id, linea ? [Number(linea)] : []);
        final = await getProject(p.id);
      } catch (e) {
        onGuardado(final);
        notifyError("Se guardó todo menos la línea", e instanceof Error ? e.message : undefined);
        return;
      }
    }
    onGuardado(final);
    notifySuccess("Proyecto actualizado");
  }

  return (
    <form className="entity-form" onSubmit={handleSubmit(guardar)}>
      <label>Nombre<input {...register("name")} required maxLength={160} /></label>
      <div className="form-grid form-grid--2">
        <label>Estado
          <select {...register("status")}>{ESTADOS_PROYECTO.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
        </label>
        {superAdmin ? (
          <label>Línea
            <select value={linea} disabled={!lineas.data} onChange={(e) => setLinea(e.target.value)}>
              <option value="">Sin línea</option>
              {(lineas.data ?? []).filter((x) => x.is_active || x.id === p.line_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        ) : null}
        <label>Tipo
          <select {...register("projectTypeId")}>
            <option value="">Sin cambiar</option>
            {tipos.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label>Área
          <select {...register("areaId")}>
            <option value="">Sin cambiar</option>
            {areas.filter((x) => x.is_active || x.id === p.area_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label>Servicio
          <select {...register("serviceId")}>
            <option value="">Ninguno</option>
            {servicios.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        <label>Producto
          <select {...register("productId")}>
            <option value="">Ninguno</option>
            {productos.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label>Inicio<input type="date" {...register("startDate")} /></label>
        <label>Fin previsto<input type="date" {...register("endDate")} /></label>
      </div>
      {canViewBudget ? <label>Presupuesto<input {...register("budgetLabel")} maxLength={80} /></label> : null}
      <label>Descripción<textarea rows={4} {...register("description")} /></label>
      {superAdmin && <ProjectVisibility summary={summary} onChange={setSummary} editing />}
      {primerError ? <p className="form-error" role="alert">{primerError}</p> : null}
      <div className="panel-actions">
        <button className="button button-primary" type="submit" disabled={isSubmitting}>{isSubmitting ? "Guardando…" : "Guardar"}</button>
        <button className="button button-ghost" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

"use client";

import { ProjectVisibility } from "@/components/proyectos/project-visibility";

import { ConMarca } from "@/components/ui/marca-icono";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  AreaItem,
  createProject,
  createProjectTask,
  DashboardClient,
  getAreas,
  getClients,
  getMe,
  getProducts,
  getProjectTypes,
  getServices,
  ProductItem,
  ProjectItem,
  ProjectTypeItem,
  ServiceItem,
} from "@/lib/api";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/alerts";
import { projectFormSchema, type ProjectFormValues } from "@/lib/validation";
import { PROJECT_TEMPLATES, type ProjectTemplate } from "@/lib/project-templates";

type ProjectFormProps = {
  onCreated: (project: ProjectItem) => void;
  client?: Pick<DashboardClient, "id" | "company_name">;
};

const statusOptions = [
  { value: "planning", label: "Planificación" },
  { value: "active", label: "Activo" },
  { value: "paused", label: "Pausado" },
  { value: "completed", label: "Completado" },
];

export function ProjectForm({ onCreated, client }: ProjectFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      name: "",
      clientId: client ? String(client.id) : "",
      projectTypeId: "",
      serviceId: "",
      productId: "",
      areaId: "",
      description: "",
      status: "planning",
      startDate: "",
      endDate: "",
    },
  });

  const [summary, setSummary] = useState<string | null>("");
  const [organizationId, setOrganizationId] = useState<number | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [clients, setClients] = useState<DashboardClient[]>([]);
  const [projectTypes, setProjectTypes] = useState<ProjectTypeItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [areas, setAreas] = useState<AreaItem[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplate | null>(null);
  const firstError = useMemo(() => Object.values(errors)[0]?.message, [errors]);
  const hasFixedClient = !!client;

  useEffect(() => {
    Promise.all([
      getMe(),
      hasFixedClient ? Promise.resolve([]) : getClients(),
      getProjectTypes(),
      getServices(),
      getProducts(),
      getAreas(),
    ])
      .then(([me, clientsData, typesData, servicesData, productsData, areasData]) => {
        setOrganizationId(me.organization_id ?? null);
        setCurrentUserId(me.id);
        setClients(clientsData);
        setProjectTypes(typesData);
        setServices(servicesData.filter((item) => item.active));
        setProducts(productsData.filter((item) => item.is_active));
        setAreas(areasData.filter((item) => item.is_active));
      })
      .catch(() => setOrganizationId(null));
  }, [hasFixedClient]);

  function applyTemplate(template: ProjectTemplate | null) {
    setSelectedTemplate(template);
    if (template) {
      setValue("name", template.name);
      setValue("description", template.description);
    }
  }

  async function onSubmit(values: ProjectFormValues) {
    if (!organizationId) {
      notifyError("No se pudo resolver la organizacion");
      return;
    }

    const parsedClientId = client?.id ?? (values.clientId ? Number(values.clientId) : null);
    const parsedProjectTypeId = Number(values.projectTypeId);
    const parsedServiceId = values.serviceId ? Number(values.serviceId) : null;
    const parsedProductId = values.productId ? Number(values.productId) : null;
    const parsedAreaId = values.areaId ? Number(values.areaId) : null;

    try {
      const created = await createProject({
        organization_id: organizationId,
        client_id: parsedClientId,
        project_type_id: parsedProjectTypeId,
        service_id: parsedServiceId,
        product_id: parsedProductId,
        area_id: parsedAreaId,
        name: values.name,
        admin_summary: summary,
        description: values.description?.trim() || undefined,
        status: values.status,
        start_date: values.startDate || null,
        end_date: values.endDate || null,
      });
      onCreated(created);

      if (selectedTemplate && currentUserId) {
        const results = await Promise.allSettled(
          selectedTemplate.checklist.map((title) =>
            createProjectTask({ project_id: created.id, assigned_user_id: currentUserId, title })
          )
        );
        const failed = results.filter((r) => r.status === "rejected").length;
        if (failed > 0) {
          notifyWarning(
            "Proyecto creado con checklist incompleto",
            `${failed} de ${selectedTemplate.checklist.length} tareas de la plantilla no se pudieron crear.`
          );
        }
      }

      reset();
      setSelectedTemplate(null);
      notifySuccess("Proyecto creado", "El proyecto fue agregado al pipeline.");
    } catch (err) {
      notifyError("No se pudo crear el proyecto", err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <form className="entity-form" onSubmit={handleSubmit(onSubmit)}>
      <div>
        <p className="card-label" style={{ marginBottom: 8 }}>Plantilla (opcional)</p>
        <div className="template-picker">
          <button
            type="button"
            className={`template-picker__option ${!selectedTemplate ? "template-picker__option--active" : ""}`}
            onClick={() => applyTemplate(null)}
          >
            <strong>En blanco</strong>
            <span className="muted-small">Sin checklist inicial</span>
          </button>
          {PROJECT_TEMPLATES.map((template) => (
            <button
              type="button"
              key={template.id}
              className={`template-picker__option ${selectedTemplate?.id === template.id ? "template-picker__option--active" : ""}`}
              onClick={() => applyTemplate(template)}
            >
              <strong>{template.id === "implementacion-siem" ? <ConMarca nombre={template.name} marca="Wazuh" /> : template.name}</strong>
              <span className="muted-small">{template.checklist.length} tareas iniciales</span>
            </button>
          ))}
        </div>
        {selectedTemplate ? (
          <ul className="template-picker__checklist">
            {selectedTemplate.checklist.map((item) => <li key={item}>{item}</li>)}
          </ul>
        ) : null}
      </div>

      <input placeholder="Nombre" {...register("name")} required />
      {client ? (
        <label className="muted-small">
          Cliente
          <input value={client.company_name} readOnly />
          <input type="hidden" {...register("clientId")} />
        </label>
      ) : (
        <select aria-label="Cliente" {...register("clientId")}>
          <option value="">Sin cliente por ahora</option>
          {clients.map((item) => (
            <option key={item.id} value={item.id}>
              {item.company_name}
            </option>
          ))}
        </select>
      )}
      <select aria-label="Tipo de proyecto" {...register("projectTypeId")} required>
        <option value="">Selecciona tipo de proyecto</option>
        {projectTypes.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
          </option>
        ))}
      </select>
      <select {...register("areaId")} aria-label="Área">
        <option value="">Área: según el servicio</option>
        {areas.map((area) => (
          <option key={area.id} value={area.id}>
            {area.name}
          </option>
        ))}
      </select>
      <select aria-label="Servicio" {...register("serviceId")}>
        <option value="">Servicio (elige servicio o producto)</option>
        {services.map((service) => (
          <option key={service.id} value={service.id}>
            {service.title}
          </option>
        ))}
      </select>
      <select aria-label="Producto" {...register("productId")}>
        <option value="">Producto (elige servicio o producto)</option>
        {products.map((product) => (
          <option key={product.id} value={product.id}>
            {product.name}
          </option>
        ))}
      </select>
      <textarea placeholder="Descripción" {...register("description")} rows={4} />
      <ProjectVisibility summary={summary} onChange={setSummary} />
      <select aria-label="Estado" {...register("status")}>
        {statusOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <div className="form-grid form-grid--2">
        <label className="muted-small">Inicio<input type="date" {...register("startDate")} /></label>
        <label className="muted-small">Fin previsto<input type="date" {...register("endDate")} /></label>
      </div>
      {firstError ? <p className="form-error">{firstError}</p> : null}
      <button className="button button-primary" type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Guardando..." : "Crear proyecto"}
      </button>
    </form>
  );
}

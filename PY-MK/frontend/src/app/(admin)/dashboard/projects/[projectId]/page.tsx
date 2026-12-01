"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  AreaItem,
  createProjectMember,
  createProjectRequirement,
  DashboardClient,
  getAreas,
  getClients,
  getProducts,
  getProject,
  getProjectMembers,
  getProjectRecommendations,
  getProjectRequirements,
  getProjectTypes,
  getProjectDocs,
  getServices,
  getSkills,
  getUsers,
  ProductItem,
  ProjectDocItem,
  ProjectItem,
  ProjectMemberItem,
  ProjectRecommendationItem,
  ProjectRequirementItem,
  ProjectTypeItem,
  ServiceItem,
  SkillItem,
  DashboardUser,
  updateProject,
} from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser, isAdminRole } from "@/lib/auth";
import { getStatusBadgeClass } from "@/lib/role-utils";
import { getDocStatusLabel, getProjectStatusLabel } from "@/lib/labels";
import { Modal } from "@/components/ui/modal";
import { ProyectosRelacionados } from "@/components/proyectos/proyectos-relacionados";
import { RelacionesProyecto } from "@/components/proyectos/relaciones";
import { PrepararDocumento } from "@/components/docs/preparar-documento";
import { ControlDocumento } from "@/components/docs/control-documento";
import { WorkWindowsBoard } from "@/components/work-windows/work-windows-board";
import { AsignarCliente } from "@/components/dashboard/asignar-cliente";
import { PruebasAceptacion } from "@/components/uat/pruebas-aceptacion";
import { Requisitos } from "@/components/requisitos/requisitos";
import { projectEditFormSchema, type ProjectEditFormValues } from "@/lib/validation";
import { QK } from "@/lib/query-keys";

type TabKey = "info" | "requirements" | "members" | "docs" | "skills" | "recommendations" | "windows" | "acceptance";

const tabs: { key: TabKey; label: string }[] = [
  { key: "info", label: "Información" },
  { key: "requirements", label: "Requisitos" },
  { key: "members", label: "Miembros" },
  { key: "docs", label: "Documentos" },
  { key: "skills", label: "Habilidades" },
  { key: "recommendations", label: "Recomendaciones" },
  { key: "windows", label: "Ventanas" },
  { key: "acceptance", label: "Aceptación" },
];

const statusOptions = [
  { value: "planning", label: "Planificación" },
  { value: "active", label: "Activo" },
  { value: "paused", label: "Pausado" },
  { value: "completed", label: "Completado" },
];

const ASSIGNMENT_LABEL: Record<string, string> = { manual: "Manual", suggested: "Sugerida", auto: "Automática" };

function nombreDe(mapa: Map<number, string>, id: number | null | undefined, fallo: boolean, vacio: string) {
  if (!id) return vacio;
  return mapa.get(id) ?? (fallo ? "No se pudo cargar" : `#${id}`);
}

function valoresEdicion(p: ProjectItem) {
  const id = (n?: number | null) => (n ? String(n) : "");
  return {
    name: p.name,
    description: p.description ?? "",
    startDate: p.start_date ?? "",
    endDate: p.end_date ?? "",
    budgetLabel: p.budget_label ?? "",
    projectTypeId: id(p.project_type_id),
    areaId: id(p.area_id),
    serviceId: id(p.service_id),
    productId: id(p.product_id),
  };
}

function fecha(valor?: string | null) {
  if (!valor) return "—";
  return valor.slice(0, 10).split("-").reverse().join("/");
}

export default function ProjectDetailPage() {
  const params = useParams();
  const projectId = Number(params?.projectId);
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabKey>("info");
  const [editMode, setEditMode] = useState(false);

  // Local override state for inline mutations
  const [localProject, setLocalProject] = useState<ProjectItem | null>(null);
  const [localMembers, setLocalMembers] = useState<ProjectMemberItem[] | null>(null);
  const [localRequirements, setLocalRequirements] = useState<ProjectRequirementItem[] | null>(null);
  const [localRecommendations, setLocalRecommendations] = useState<ProjectRecommendationItem[] | null>(null);

  const { data: projectData, isLoading: projectLoading, error: projectError } = useQuery<ProjectItem>({
    queryKey: QK.project(projectId),
    queryFn: () => getProject(projectId),
    enabled: !!projectId,
  });

  const { data: membersData = [], isError: membersError } = useQuery<ProjectMemberItem[]>({
    queryKey: QK.projectMembers(projectId),
    queryFn: () => getProjectMembers(projectId),
    enabled: !!projectId,
  });

  const { data: requirementsData = [], isError: requirementsError } = useQuery<ProjectRequirementItem[]>({
    queryKey: ["project-requirements", projectId],
    queryFn: () => getProjectRequirements(projectId),
    enabled: !!projectId,
  });

  const { data: recommendationsData = [], isError: recommendationsError } = useQuery<ProjectRecommendationItem[]>({
    queryKey: ["project-recommendations", projectId],
    queryFn: () => getProjectRecommendations(projectId),
    enabled: !!projectId,
  });

  const { data: docs = [], isError: docsError } = useQuery<ProjectDocItem[]>({
    queryKey: QK.projectDocs({ project_id: projectId }),
    queryFn: () => getProjectDocs({ project_id: projectId }),
    enabled: !!projectId,
  });

  const { data: clients = [], isError: clientsError } = useQuery<DashboardClient[]>({
    queryKey: QK.clients(),
    queryFn: () => getClients(),
    enabled: !!projectId,
  });

  const { data: areas = [], isError: areasError } = useQuery<AreaItem[]>({
    queryKey: QK.areas(),
    queryFn: () => getAreas(),
    enabled: !!projectId,
  });

  const { data: projectTypes = [], isError: projectTypesError } = useQuery<ProjectTypeItem[]>({
    queryKey: QK.projectTypes(),
    queryFn: () => getProjectTypes(),
    enabled: !!projectId,
  });

  const { data: services = [], isError: servicesError } = useQuery<ServiceItem[]>({
    queryKey: QK.services(),
    queryFn: () => getServices(),
    enabled: !!projectId,
  });

  const { data: products = [], isError: productsError } = useQuery<ProductItem[]>({
    queryKey: QK.products(),
    queryFn: () => getProducts(),
    enabled: !!projectId,
  });

  const { data: skills = [], isError: skillsError } = useQuery<SkillItem[]>({
    queryKey: QK.skills(),
    queryFn: () => getSkills(),
    enabled: !!projectId,
  });

  const { data: users = [], isError: usersError } = useQuery<DashboardUser[]>({
    queryKey: QK.users(),
    queryFn: () => getUsers(),
    enabled: !!projectId,
  });

  const project = localProject ?? projectData ?? null;
  const members = localMembers ?? membersData;
  const requirements = localRequirements ?? requirementsData;
  const recommendations = localRecommendations ?? recommendationsData;

  const setProject = setLocalProject;
  const setMembers = (updater: ProjectMemberItem[] | ((prev: ProjectMemberItem[]) => ProjectMemberItem[])) => {
    setLocalMembers((prev) => typeof updater === "function" ? updater(prev ?? membersData) : updater);
  };
  const setRequirements = (updater: ProjectRequirementItem[] | ((prev: ProjectRequirementItem[]) => ProjectRequirementItem[])) => {
    setLocalRequirements((prev) => typeof updater === "function" ? updater(prev ?? requirementsData) : updater);
  };
  const setRecommendations = (updater: ProjectRecommendationItem[] | ((prev: ProjectRecommendationItem[]) => ProjectRecommendationItem[])) => {
    setLocalRecommendations((prev) => typeof updater === "function" ? updater(prev ?? recommendationsData) : updater);
  };

  const loading = projectLoading;
  const error = projectError ? (projectError instanceof Error ? projectError.message : "No se pudo cargar el proyecto") : "";

  const [memberOpen, setMemberOpen] = useState(false);
  const [requirementOpen, setRequirementOpen] = useState(false);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState("");
  const [memberAllocation, setMemberAllocation] = useState("");
  const [memberRequired, setMemberRequired] = useState(false);
  const [memberPublishing, setMemberPublishing] = useState(false);
  const [requirementSkillId, setRequirementSkillId] = useState("");
  const [requirementLevel, setRequirementLevel] = useState("");
  const [requirementRequired, setRequirementRequired] = useState(true);
  const [savingMember, setSavingMember] = useState(false);
  const [savingRequirement, setSavingRequirement] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    formState: { errors: editErrors, isSubmitting: editSubmitting },
  } = useForm<ProjectEditFormValues>({
    resolver: zodResolver(projectEditFormSchema),
    defaultValues: { name: "", status: "planning" },
  });
  const firstEditError = useMemo(() => Object.values(editErrors)[0]?.message, [editErrors]);

  useEffect(() => {
    if (!project) return;
    const allowedStatuses = new Set(statusOptions.map((option) => option.value));
    const normalizedStatus = allowedStatuses.has(project.status) ? (project.status as ProjectEditFormValues["status"]) : "planning";
    resetEdit({
      ...valoresEdicion(project),
      status: normalizedStatus,
    });
  }, [project, resetEdit]);

  function cancelEdit() {
    if (!project) return;
    const allowedStatuses = new Set(statusOptions.map((option) => option.value));
    const normalizedStatus = allowedStatuses.has(project.status) ? (project.status as ProjectEditFormValues["status"]) : "planning";
    resetEdit({
      ...valoresEdicion(project),
      status: normalizedStatus,
    });
    setEditMode(false);
  }

  const clientMap = useMemo(() => new Map(clients.map((item) => [item.id, item.company_name])), [clients]);
  const areaMap = useMemo(() => new Map(areas.map((item) => [item.id, item.name])), [areas]);
  const typeMap = useMemo(() => new Map(projectTypes.map((item) => [item.id, item.name])), [projectTypes]);
  const serviceMap = useMemo(() => new Map(services.map((item) => [item.id, item.title])), [services]);
  const productMap = useMemo(() => new Map(products.map((item) => [item.id, item.name])), [products]);
  const skillMap = useMemo(() => new Map(skills.map((item) => [item.id, item.name])), [skills]);

  const collaboratorOptions = users.filter((user) => user.role_code !== "client");

  async function handleAddMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedUserId = Number(memberUserId);
    if (!parsedUserId) {
      notifyError("Selecciona un colaborador");
      return;
    }
    setSavingMember(true);
    try {
      await createProjectMember({
        project_id: projectId,
        user_id: parsedUserId,
        role_in_project: memberRole || null,
        allocation_percentage: memberAllocation ? Number(memberAllocation) : null,
        can_publish_docs: memberPublishing,
        assignment_type: "manual",
        is_required: memberRequired,
      });
      const refreshed = await getProjectMembers(projectId);
      setMembers(refreshed);
      setMemberOpen(false);
      setMemberUserId("");
      setMemberRole("");
      setMemberAllocation("");
      setMemberRequired(false);
      setMemberPublishing(false);
      notifySuccess("Miembro asignado");
    } catch (err) {
      notifyError("No se pudo asignar", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingMember(false);
    }
  }

  async function handleAddRequirement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedSkillId = Number(requirementSkillId);
    if (!parsedSkillId) {
      notifyError("Selecciona una habilidad");
      return;
    }
    setSavingRequirement(true);
    try {
      const created = await createProjectRequirement({
        project_id: projectId,
        skill_id: parsedSkillId,
        level: requirementLevel || null,
        is_required: requirementRequired,
      });
      setRequirements((current) => [...current, created]);
      setRequirementOpen(false);
      setRequirementSkillId("");
      setRequirementLevel("");
      setRequirementRequired(true);
      notifySuccess("Requerimiento agregado");
    } catch (err) {
      notifyError("No se pudo agregar", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingRequirement(false);
    }
  }

  async function refreshRecommendations() {
    setRefreshing(true);
    try {
      const refreshed = await getProjectRecommendations(projectId, true);
      setRecommendations(refreshed);
      notifySuccess("Recomendaciones actualizadas");
    } catch (err) {
      notifyError("No se pudo actualizar", err instanceof Error ? err.message : undefined);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleUpdate(values: ProjectEditFormValues) {
    try {
      const id = (v?: string) => (v ? Number(v) : null);
      const updated = await updateProject(projectId, {
        name: values.name,
        status: values.status,
        description: values.description?.trim() || null,
        start_date: values.startDate || null,
        end_date: values.endDate || null,
        budget_label: values.budgetLabel?.trim() || null,
        project_type_id: id(values.projectTypeId),
        area_id: id(values.areaId),
        service_id: id(values.serviceId),
        product_id: id(values.productId),
      });
      setProject(updated);
      queryClient.invalidateQueries({ queryKey: QK.projects() });
      setEditMode(false);
      notifySuccess("Proyecto actualizado");
    } catch (err) {
      notifyError("No se pudo actualizar", err instanceof Error ? err.message : undefined);
    }
  }

  function parseReason(reason?: string | null) {
    if (!reason) return null;
    try {
      return JSON.parse(reason) as { matches?: { skill_id: number; score: number }[] };
    } catch {
      return null;
    }
  }

  if (loading) {
    return <div className="state-panel">Cargando proyecto...</div>;
  }

  if (error || !project) {
    return <div className="state-panel state-error" role="alert">{error || "Proyecto no encontrado"}</div>;
  }

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Proyecto</p>
          <h2>{project.name}</h2>
        </div>
        <div className="panel-actions">
          <Link className="button button-primary" href={`/dashboard/projects/${project.id}/centro`}>
            Centro de mando
          </Link>
          <Link className="button button-ghost" href="/dashboard/projects">
            Volver
          </Link>
          <span className={`badge ${getStatusBadgeClass(project.status)}`}>{getProjectStatusLabel(project.status)}</span>
        </div>
      </div>

      <div className="tab-list">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            className={`tab ${activeTab === tab.key ? "tab-active" : ""}`}
            type="button"
            aria-pressed={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "info" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Proyecto</p>
              <h3>Información general</h3>
            </div>
            <div className="panel-actions">
              <button className="button button-ghost" type="button" onClick={() => setEditMode((current) => !current)}>
                {editMode ? "Cerrar" : "Editar"}
              </button>
            </div>
          </div>
          {!project.client_id && isAdminRole(getStoredUser()?.role ?? "") ? (
            <AsignarCliente
              projectId={project.id}
              clients={clients}
              error={clientsError}
              onAssigned={(actualizado) => {
                setProject(actualizado);
                queryClient.setQueryData(QK.project(projectId), actualizado);
              }}
            />
          ) : null}
          <div className="card-meta">
            <div>
              <span className="card-label">Cliente</span>
              <span>{nombreDe(clientMap, project.client_id, clientsError, "Sin cliente")}</span>
            </div>
            <div>
              <span className="card-label">Tipo</span>
              <span>{nombreDe(typeMap, project.project_type_id, projectTypesError, "Sin tipo")}</span>
            </div>
            <div>
              <span className="card-label">Área</span>
              <span>{nombreDe(areaMap, project.area_id, areasError, "Sin área")}</span>
            </div>
            <div>
              <span className="card-label">Servicio</span>
              <span>{nombreDe(serviceMap, project.service_id, servicesError, "Sin servicio")}</span>
            </div>
            <div>
              <span className="card-label">Producto</span>
              <span>{nombreDe(productMap, project.product_id, productsError, "Sin producto")}</span>
            </div>
            <div>
              <span className="card-label">Presupuesto</span>
              <span>{project.budget_label || "Sin definir"}</span>
            </div>
            <div>
              <span className="card-label">Inicio</span>
              <span>{fecha(project.start_date)}</span>
            </div>
            <div>
              <span className="card-label">Fin</span>
              <span>{fecha(project.end_date)}</span>
            </div>
            <div>
              <span className="card-label">Actualizado</span>
              <span>{fecha(project.updated_at)}</span>
            </div>
          </div>
          {editMode ? (
            <form className="entity-form" onSubmit={handleSubmitEdit(handleUpdate)}>
              <label>Nombre<input {...registerEdit("name")} required maxLength={160} /></label>
              <label>
                Tipo
                <select {...registerEdit("projectTypeId")}>
                  <option value="">Sin cambiar</option>
                  {projectTypes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
              <label>
                Área
                <select {...registerEdit("areaId")}>
                  <option value="">Sin cambiar</option>
                  {areas.filter((x) => x.is_active || x.id === project.area_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
              <label>
                Servicio
                <select {...registerEdit("serviceId")}>
                  <option value="">Ninguno</option>
                  {services.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                </select>
              </label>
              <label>
                Producto
                <select {...registerEdit("productId")}>
                  <option value="">Ninguno</option>
                  {products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
              <label>Presupuesto<input {...registerEdit("budgetLabel")} maxLength={80} /></label>
              <select aria-label="Estado" {...registerEdit("status")}>
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <textarea aria-label="Descripción" placeholder="Descripción" rows={4} {...registerEdit("description")} />
              <div className="table-row table-row-wide">
                <input type="date" aria-label="Inicio" {...registerEdit("startDate")} />
                <input type="date" aria-label="Fin" {...registerEdit("endDate")} />
              </div>
              {firstEditError ? <p className="form-error">{firstEditError}</p> : null}
              <div className="panel-actions">
                <button className="button button-primary" type="submit" disabled={editSubmitting}>
                  {editSubmitting ? "Guardando..." : "Guardar"}
                </button>
                <button className="button button-ghost" type="button" onClick={cancelEdit}>
                  Cancelar
                </button>
              </div>
            </form>
          ) : project.description ? (
            <p className="card-subtitle">{project.description}</p>
          ) : (
            <p className="card-subtitle">Sin descripción</p>
          )}
        </article>
      ) : null}

      {activeTab === "info" && isAdminRole(getStoredUser()?.role ?? "") ? (
        <>
          <RelacionesProyecto projectId={projectId} />
          <ProyectosRelacionados projectId={projectId} />
        </>
      ) : null}
      {activeTab === "members" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Equipo</p>
              <h3>Miembros asignados</h3>
            </div>
            <div className="panel-actions">
              <button className="button button-primary" type="button" onClick={() => setMemberOpen(true)}>
                Asignar miembro
              </button>
            </div>
          </div>
          {membersError && !localMembers ? (
            <p className="form-error" role="alert">No se pudieron cargar los miembros.</p>
          ) : members.length === 0 ? (
            <div className="empty-state">No hay miembros asignados.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head table-row-wide">
                <span>Nombre</span>
                <span>Rol</span>
                <span>Asignación</span>
                <span>Tipo</span>
              </div>
              {members.map((member) => (
                <div className="table-row table-row-wide" key={member.id}>
                  <span>{member.user_name || member.user_email || `#${member.user_id}`}</span>
                  <span>{member.role_in_project || "Colaborador"}</span>
                  <span>{member.allocation_percentage ? `${member.allocation_percentage}%` : "-"}</span>
                  <span>{ASSIGNMENT_LABEL[member.assignment_type] ?? member.assignment_type}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : null}

      {activeTab === "docs" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Documentos</p>
              <h3>Documentos vinculados</h3>
            </div>
          </div>
          <PrepararDocumento projectId={projectId} docs={docs} />
          {docsError ? (
            <p className="form-error" role="alert">No se pudieron cargar los documentos.</p>
          ) : docs.length === 0 ? (
            <div className="empty-state">No hay documentos vinculados.</div>
          ) : (
            <div className="doc-grid">
              {docs.map((doc) => (
                <article className="panel doc-card" key={doc.id}>
                  <div className="doc-card__head">
                    <div>
                      <p className="eyebrow">Documento</p>
                      <h3>{doc.title}</h3>
                    </div>
                    <span className={`badge badge-${doc.status}`}>{getDocStatusLabel(doc.status)}</span>
                  </div>
                  {doc.summary ? <p className="doc-summary">{doc.summary}</p> : null}
                  {doc.github_url ? (
                    <a className="link-inline" href={doc.github_url} target="_blank" rel="noreferrer">
                      Ver en GitHub
                    </a>
                  ) : null}
                  <ControlDocumento doc={doc}
                    onCambio={() => queryClient.invalidateQueries({ queryKey: QK.projectDocs({ project_id: projectId }) })} />
                </article>
              ))}
            </div>
          )}
        </article>
      ) : null}

      {activeTab === "skills" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Habilidades</p>
              <h3>Requerimientos del proyecto</h3>
            </div>
            <div className="panel-actions">
              <button className="button button-primary" type="button" onClick={() => setRequirementOpen(true)}>
                Agregar habilidad
              </button>
            </div>
          </div>
          {requirementsError && !localRequirements ? (
            <p className="form-error" role="alert">No se pudieron cargar los requerimientos.</p>
          ) : requirements.length === 0 ? (
            <div className="empty-state">No hay requerimientos definidos.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head table-row-wide">
                <span>Habilidad</span>
                <span>Nivel</span>
                <span>Requerido</span>
                <span>Creado</span>
              </div>
              {requirements.map((req) => (
                <div className="table-row table-row-wide" key={req.id}>
                  <span>{req.skill_name || skillMap.get(req.skill_id) || `Habilidad #${req.skill_id}`}</span>
                  <span>{req.level || "-"}</span>
                  <span>{req.is_required ? "Sí" : "No"}</span>
                  <span>{fecha(req.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : null}

      {activeTab === "windows" ? <WorkWindowsBoard mode="staff" projectId={projectId} /> : null}

      {activeTab === "requirements" ? <Requisitos projectId={projectId} modo="equipo" /> : null}

      {activeTab === "acceptance" ? <PruebasAceptacion projectId={projectId} modo="equipo" /> : null}

      {activeTab === "recommendations" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Recomendaciones</p>
              <h3>Colaboradores sugeridos</h3>
            </div>
            <div className="panel-actions">
              <button className="button button-secondary" type="button" onClick={refreshRecommendations} disabled={refreshing}>
                {refreshing ? "Calculando..." : "Recalcular"}
              </button>
            </div>
          </div>
          {recommendationsError && !localRecommendations ? (
            <p className="form-error" role="alert">No se pudieron cargar las recomendaciones.</p>
          ) : recommendations.length === 0 ? (
            <div className="empty-state">No hay recomendaciones disponibles.</div>
          ) : (
            <div className="card-grid">
              {recommendations.map((rec) => {
                const reason = parseReason(rec.reason_json);
                const matchCount = reason?.matches?.length ?? 0;
                return (
                  <article className="card" key={rec.id}>
                    <div className="card-header">
                      <div className="card-title">
                        <strong>{rec.user_name || rec.user_email || `#${rec.user_id}`}</strong>
                        <span className="card-subtitle">Puntuación {rec.score.toFixed(2)}</span>
                      </div>
                      <span className="badge badge-approved">{!rec.status || rec.status === "suggested" ? "Sugerido" : rec.status}</span>
                    </div>
                    <p className="card-subtitle">Coincidencias: {matchCount}</p>
                  </article>
                );
              })}
            </div>
          )}
        </article>
      ) : null}

      <Modal isOpen={memberOpen} title="Asignar miembro" onClose={() => setMemberOpen(false)}>
        <form className="entity-form" onSubmit={handleAddMember}>
          {usersError ? <p className="form-error" role="alert">No se pudo cargar la lista de colaboradores.</p> : null}
          <select aria-label="Colaborador" value={memberUserId} onChange={(event) => setMemberUserId(event.target.value)} required>
            <option value="">Selecciona un colaborador</option>
            {collaboratorOptions.map((user) => (
              <option key={user.id} value={user.id}>
                {user.full_name}
              </option>
            ))}
          </select>
          <input aria-label="Rol en el proyecto" placeholder="Rol en el proyecto" value={memberRole} onChange={(event) => setMemberRole(event.target.value)} />
          <input
            type="number" min={0} max={100} aria-label="Asignación (%)"
            placeholder="Asignación (%)"
            value={memberAllocation}
            onChange={(event) => setMemberAllocation(event.target.value)}
          />
          <label className="checkbox-row">
            <input type="checkbox" checked={memberRequired} onChange={(event) => setMemberRequired(event.target.checked)} />
            Requerido
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={memberPublishing} onChange={(event) => setMemberPublishing(event.target.checked)} />
            Puede publicar documentos
          </label>
          <div className="panel-actions">
            <button className="button button-primary" type="submit" disabled={savingMember}>
              {savingMember ? "Guardando..." : "Asignar"}
            </button>
            <button className="button button-ghost" type="button" onClick={() => setMemberOpen(false)}>
              Cancelar
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={requirementOpen} title="Agregar requerimiento" onClose={() => setRequirementOpen(false)}>
        <form className="entity-form" onSubmit={handleAddRequirement}>
          {skillsError ? <p className="form-error" role="alert">No se pudo cargar la lista de habilidades.</p> : null}
          <select aria-label="Habilidad" value={requirementSkillId} onChange={(event) => setRequirementSkillId(event.target.value)} required>
            <option value="">Selecciona una habilidad</option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </select>
          <input aria-label="Nivel" placeholder="Nivel (ej: Senior)" value={requirementLevel} onChange={(event) => setRequirementLevel(event.target.value)} />
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={requirementRequired}
              onChange={(event) => setRequirementRequired(event.target.checked)}
            />
            Requerido
          </label>
          <div className="panel-actions">
            <button className="button button-primary" type="submit" disabled={savingRequirement}>
              {savingRequirement ? "Guardando..." : "Agregar"}
            </button>
            <button className="button button-ghost" type="button" onClick={() => setRequirementOpen(false)}>
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

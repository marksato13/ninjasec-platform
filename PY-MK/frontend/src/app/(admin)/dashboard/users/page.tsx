"use client";

import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DateLabel } from "@/components/ui/date-label";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { UserCard, UserStatus } from "@/components/ui/user-card";
import { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { DashboardUser, archiveUser, deleteUser, getUsers, updateUser } from "@/lib/api";
import { confirmDeleteStrict, notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser } from "@/lib/auth";
import { QK } from "@/lib/query-keys";
import { UserForm } from "@/components/forms/user-form";
import { BackupCodes } from "@/components/usuarios/backup-codes";
import { EnlaceClave } from "@/components/usuarios/enlace-clave";
import { JOB_TITLE_OPTIONS } from "@/lib/constants";
import {
  formatDashboardRoleLabel,
  getAccessLabel,
  getRoleBadgeClass,
} from "@/lib/role-utils";
import { Modal } from "@/components/ui/modal";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { ViewModeToggle } from "@/components/ui/view-mode-toggle";
import { useBulkSelection } from "@/lib/hooks/use-bulk-selection";
import { userEditFormSchema, type UserEditFormValues } from "@/lib/validation";
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink, Pencil, Plus, Trash2, Users } from "lucide-react";

const PAGE_SIZE = 12;
const COLUMNS = {
  full_name: "Usuario", job_title: "Cargo", role_code: "Rol", is_active: "Estado", last_login_at: "Último acceso",
} as const;
type SortColumn = keyof typeof COLUMNS;

const EDIT_ROLE_OPTIONS = [
  { value: "super_admin", label: "Super Admin", group: "Super Admins" },
  { value: "admin", label: "Admin", group: "Administradores" },
  { value: "collaborator", label: "Carnalito", group: "Carnalitos" },
  { value: "client", label: "Cliente", group: "Clientes" },
];

// Consultar aliados en el directorio no habilita asignar ese rol al editar.
const DIRECTORY_ROLES = [
  ...EDIT_ROLE_OPTIONS,
  { value: "partner", label: "Aliado", group: "Aliados" },
];

export default function UsersPage() {
  const currentUser  = getStoredUser();
  const isSuperAdmin = currentUser?.role === "super_admin";
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [updatedFrom, setUpdatedFrom] = useState("");
  const [updatedTo, setUpdatedTo] = useState("");
  const [editingUser, setEditingUser] = useState<DashboardUser | null>(null);
  const [editRole, setEditRole] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [ownCodesOpen, setOwnCodesOpen] = useState(false);
  const [recoveryUser, setRecoveryUser] = useState<DashboardUser | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewUser, setViewUser] = useState<DashboardUser | null>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ column: SortColumn; asc: boolean }>({ column: "full_name", asc: true });
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    setValue: setEditValue,
    control: controlEdit,
    formState: { errors: editErrors, isSubmitting: editSubmitting },
  } = useForm<UserEditFormValues>({
    resolver: zodResolver(userEditFormSchema),
    defaultValues: {
      fullName: "",
      jobTitle: "",
      customJobTitle: "",
      isActive: true,
    },
  });
  const editJobTitleValue = useWatch({ control: controlEdit, name: "jobTitle" });
  const editActiveValue = useWatch({ control: controlEdit, name: "isActive" });
  const firstEditError = useMemo(() => Object.values(editErrors)[0]?.message, [editErrors]);

  const queryClient = useQueryClient();
  const { data, isLoading, error: queryError } = useQuery({
    queryKey: QK.users(),
    queryFn: () => getUsers(),
  });

  const users = useMemo(() => data ?? [], [data]);

  const errorCarga = queryError
    ? queryError instanceof Error ? queryError.message : "No se pudo cargar usuarios"
    : "";

  function matchesDateRange(dateValue: string | null | undefined, from: string, to: string) {
    if (!from && !to) return true;
    if (!dateValue) return false;
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return false;
    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;
    if (fromDate && date < fromDate) return false;
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      if (date > end) return false;
    }
    return true;
  }

  const q = query.trim().toLowerCase();
  const filteredUsers = users.filter((user) => {
    const roleCode = user.role_code?.toLowerCase();
    const role = DIRECTORY_ROLES.find(({ value }) => value === roleCode);
    const matchesQuery = q
      ? [user.full_name, user.email, user.job_title, roleCode, role?.label, role?.group]
          .filter(Boolean)
          .some((value) => value?.toLowerCase().includes(q))
      : true;
    const matchesRole = roleFilter === "all" || roleCode === roleFilter;
    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "active"
          ? user.is_active
          : !user.is_active;
    const matchesCreated = matchesDateRange(user.created_at ?? null, createdFrom, createdTo);
    const matchesUpdated = matchesDateRange(user.updated_at ?? null, updatedFrom, updatedTo);
    return matchesQuery && matchesRole && matchesStatus && matchesCreated && matchesUpdated;
  });

  const currentPage = Math.max(1, Math.min(page, Math.ceil(filteredUsers.length / PAGE_SIZE)));
  const offset = (currentPage - 1) * PAGE_SIZE;
  const rows = [...filteredUsers].sort((a, b) => {
    const first = a[sort.column];
    const second = b[sort.column];
    if (first == null || second == null) return Number(first == null) - Number(second == null);
    const order = String(first).localeCompare(String(second), "es-PE", { numeric: true, sensitivity: "base" });
    return sort.asc ? order : -order;
  }).slice(offset, offset + PAGE_SIZE);
  const bulk = useBulkSelection(rows.map((u) => u.id));

  const activeCount   = users.filter((u) => u.is_active).length;
  const filteredCount = filteredUsers.length;
  const roleCounts    = useMemo(() => {
    const map: Record<string, number> = {};
    for (const u of users) {
      const key = (u.role_code ?? "").toLowerCase();
      map[key] = (map[key] ?? 0) + 1;
    }
    return map;
  }, [users]);

  function startEdit(user: DashboardUser) {
    setEditingUser(user);
    const currentRole = user.role_code?.toLowerCase();
    setEditRole(EDIT_ROLE_OPTIONS.some(({ value }) => value === currentRole) ? currentRole : "");
    const jobTitleValue = user.job_title && JOB_TITLE_OPTIONS.includes(user.job_title) ? user.job_title : user.job_title ? "Otro" : "";
    const customValue = user.job_title && !JOB_TITLE_OPTIONS.includes(user.job_title) ? user.job_title : "";
    resetEdit({
      fullName: user.full_name,
      jobTitle: jobTitleValue,
      customJobTitle: customValue,
      isActive: user.is_active,
    });
    setEditOpen(true);
  }

  function closeEdit() {
    setEditOpen(false);
    setEditingUser(null);
  }

  function openView(user: DashboardUser) {
    setViewUser(user);
    setViewOpen(true);
  }

  function closeView() {
    setViewUser(null);
    setViewOpen(false);
  }

  async function handleSaveEdit(values: UserEditFormValues) {
    if (!editingUser) return;
    setError("");
    const resolvedJobTitle = values.jobTitle === "Otro" ? values.customJobTitle : values.jobTitle;
    const normalizedJobTitle = resolvedJobTitle?.trim() || null;
    try {
      const updated = await updateUser(editingUser.id, {
        full_name: values.fullName,
        job_title: normalizedJobTitle,
        is_active: values.isActive,
        ...(isSuperAdmin && editRole && editRole !== editingUser.role_code?.toLowerCase() ? { role_code: editRole } : {}),
      });
      queryClient.setQueryData(QK.users(), (current?: DashboardUser[]) =>
        current ? current.map((item) => (item.id === updated.id ? updated : item)) : [updated]
      );
      if (updated.role_code === "collaborator") {
        void queryClient.invalidateQueries({ queryKey: QK.collaborators() });
      }
      notifySuccess("Usuario actualizado");
      closeEdit();
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo actualizar el usuario";
      setError(message);
      notifyError("No se pudo actualizar el usuario", message);
    }
  }

  async function handleDelete(userId: number) {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    const confirmed = await confirmDeleteStrict({
      title: "¿Eliminar este usuario?",
      text: "La cuenta se eliminará de forma permanente y su correo quedará libre. Se conservarán los eventos de auditoría sin identificar a la persona. Si hay vínculos de negocio, el borrado se bloqueará.",
      expected: target.email,
      inputLabel: "Escribe el email del usuario para confirmar:",
    });
    if (!confirmed) return;
    try {
      await deleteUser(userId);
      queryClient.setQueryData(QK.users(), (current?: DashboardUser[]) =>
        current ? current.filter((item) => item.id !== userId) : []
      );
      if (editingUser?.id === userId) closeEdit();
      notifySuccess("Usuario eliminado");
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo eliminar el usuario";
      setError(message);
      notifyError("No se pudo eliminar el usuario", message);
    }
  }

  async function handleArchive(target: DashboardUser) {
    const confirmed = await confirmDeleteStrict({
      title: "¿Archivar esta cuenta?",
      text: "Se perderá el acceso, se cerrarán sus sesiones y se liberará el correo. Se conservará el historial.",
      expected: target.email,
      inputLabel: "Escribe el correo de la cuenta para confirmar",
    });
    if (!confirmed) return;
    try {
      await archiveUser(target.id);
      void queryClient.invalidateQueries({ queryKey: QK.users() });
      notifySuccess("Cuenta archivada");
    } catch (err) {
      notifyError("No se pudo archivar la cuenta", err instanceof Error ? err.message : "Vuelve a intentarlo.");
    }
  }

  async function handleBulkDelete() {
    const ids = [...bulk.selected];
    const confirmed = await confirmDeleteStrict({
      title: `¿Eliminar ${ids.length} usuario${ids.length === 1 ? "" : "s"}?`,
      text: "Esta acción eliminará las cuentas seleccionadas de forma permanente y no se puede deshacer.",
      expected: "ELIMINAR",
      inputLabel: "Escribe ELIMINAR para confirmar:",
    });
    if (!confirmed) return;
    const results = await Promise.allSettled(ids.map((id) => deleteUser(id)));
    const failed = results.filter((r) => r.status === "rejected").length;
    const borrados = ids.filter((_, i) => results[i].status === "fulfilled");
    queryClient.setQueryData(QK.users(), (current?: DashboardUser[]) =>
      current ? current.filter((item) => !borrados.includes(item.id)) : []
    );
    bulk.clear();
    if (failed > 0) notifyError("Algunos usuarios no se pudieron eliminar", `${failed} de ${ids.length} siguen en la lista. Si tienen datos asociados, archívalos desde su menú.`);
    else notifySuccess("Usuarios eliminados");
  }

  function resetFilters() {
    setPage(1);
    setQuery("");
    setRoleFilter("all");
    setStatusFilter("all");
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
  }

  function actionsFor(user: DashboardUser, compact = false) {
    return (
      <>
        <Button variant={compact ? "link" : "primary"} onClick={() => openView(user)}>Ver perfil</Button>
        {!compact && <Button variant="secondary" onClick={() => startEdit(user)}>Editar</Button>}
        {(isSuperAdmin || compact) && (
          <DropdownMenu label={"Acciones de " + user.full_name}>
            {isSuperAdmin && currentUser?.id === user.id && (
              <button type="button" onClick={() => setOwnCodesOpen(true)}>Mis códigos de respaldo</button>
            )}
            {isSuperAdmin && user.is_active && user.role_code !== "super_admin" && user.email && (
              <button type="button" onClick={() => setRecoveryUser(user)}>Restablecer contraseña</button>
            )}
            {compact && <button type="button" onClick={() => startEdit(user)}><Pencil size={16} aria-hidden="true" />Editar</button>}
            {isSuperAdmin && currentUser?.id !== user.id && (
                <button type="button" onClick={() => handleArchive(user)}>Archivar cuenta</button>
              )}
              {isSuperAdmin && (
              <button className="danger-action" type="button" onClick={() => handleDelete(user.id)}>
                <Trash2 size={16} aria-hidden="true" />Eliminar
              </button>
            )}
          </DropdownMenu>
        )}
      </>
    );
  }

  return (
    <section className="page-stack">
      <div className="section-heading">
        <h2>Gestión de usuarios</h2>
        <div className="panel-actions">
          <ViewModeToggle mode={viewMode} onChange={setViewMode} />
          <Button onClick={() => setCreateOpen(true)}><Plus size={18} aria-hidden="true" />Nuevo usuario</Button>
        </div>
      </div>

      {!isLoading && !queryError && <div className="panel-actions">
        {DIRECTORY_ROLES.map(({ value, label }) => {
          const count = roleCounts[value] ?? 0;
          return (
            <button key={value} type="button"
              onClick={() => { setRoleFilter(roleFilter === value ? "all" : value); setPage(1); }}
              aria-pressed={roleFilter === value}
              className={`badge badge-role ${getRoleBadgeClass(value)}`}
              style={{ cursor: "pointer", fontSize: "0.78rem", padding: "5px 12px", border: `1px solid ${roleFilter === value ? "var(--primary)" : "transparent"}` }}
            >
              {label} <strong style={{ marginLeft: 4 }}>{count}</strong>
            </button>
          );
        })}
        <span style={{ color: "var(--muted)", fontSize: "0.78rem", alignSelf: "center" }}>
          {activeCount} activos · {users.length - activeCount} inactivos
        </span>
      </div>}

      {error || errorCarga ? <p className="form-error" role="alert">{error || errorCarga}</p> : null}
      <div className="panel filters-panel" onChange={() => setPage(1)}>
        <div className="filters-grid">
          <input aria-label="Buscar por nombre, email o rol"
            className="filters-search"
            placeholder="Buscar por nombre, email o rol"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select aria-label="Todos los roles" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
            <option value="all">Todos los roles</option>
            {DIRECTORY_ROLES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Todos los estados" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>
        </div>
        <div className="stack-row">
          <span className="muted-small" role="status">{!isLoading && !queryError && filteredCount + " usuarios"}</span>
          <Button variant="ghost" onClick={resetFilters}>Limpiar filtros</Button>
        </div>
        <details>
        <summary className="cursor-pointer">Filtrar por fechas</summary>
        <div className="filters-dates mt-3">
          <label>
            <span>Creado desde</span>
            <input type="date" value={createdFrom} onChange={(event) => setCreatedFrom(event.target.value)} />
          </label>
          <label>
            <span>Creado hasta</span>
            <input type="date" value={createdTo} onChange={(event) => setCreatedTo(event.target.value)} />
          </label>
          <label>
            <span>Actualizado desde</span>
            <input type="date" value={updatedFrom} onChange={(event) => setUpdatedFrom(event.target.value)} />
          </label>
          <label>
            <span>Actualizado hasta</span>
            <input type="date" value={updatedTo} onChange={(event) => setUpdatedTo(event.target.value)} />
          </label>
        </div>
        </details>
      </div>

      {isLoading ? <Skeleton label="Cargando usuarios" /> : queryError ? null : filteredUsers.length === 0 ? (
        <EmptyState icon={Users} title="Sin coincidencias" description="Busca por nombre o correo, o vuelve a ver todos los usuarios." action={{ label: "Limpiar filtros", onClick: resetFilters }} />
      ) : viewMode === "cards" ? (
        <div className="category-grid">
          {DIRECTORY_ROLES.map(({ value: role, group: heading }) => {
            const group = filteredUsers.filter((user) => user.role_code?.toLowerCase() === role);
            if (!group.length) return null;
            return (
              <section key={role} className="category-block">
                <div className="category-title">
                  <h3 className="m-0 text-base font-semibold">{heading}</h3>
                  <span className="badge">{group.length}</span>
                </div>
                <div className="card-grid">
                  {group.map((user) => <UserCard user={user} key={user.id}>{actionsFor(user)}</UserCard>)}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="panel data-table">
          {isSuperAdmin && (
            <BulkActionBar
              count={bulk.count}
              itemLabel="usuario"
              onClear={bulk.clear}
              actions={[{ label: "Eliminar", variant: "danger", icon: <Trash2 size={14} />, onClick: handleBulkDelete }]}
            />
          )}
          <table aria-label="Usuarios registrados">
            <thead>
              <tr>
                {isSuperAdmin && <th scope="col"><input type="checkbox" checked={bulk.allSelected} onChange={bulk.toggleAll} aria-label="Seleccionar a todos en esta página" /></th>}
                {(Object.keys(COLUMNS) as SortColumn[]).map((column) => {
                  const sorted = sort.column === column;
                  const Icon = sorted ? sort.asc ? ArrowUp : ArrowDown : ArrowUpDown;
                  return (
                    <th key={column} scope="col" aria-sort={sorted ? sort.asc ? "ascending" : "descending" : "none"}>
                      <Button variant="ghost" onClick={() => { setPage(1); setSort({ column, asc: !sorted || !sort.asc }); }}>
                        {COLUMNS[column]}<Icon size={16} aria-hidden="true" />
                      </Button>
                    </th>
                  );
                })}
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((user) => (
                <tr key={user.id}>
                  {isSuperAdmin && <td><input type="checkbox" checked={bulk.isSelected(user.id)} onChange={() => bulk.toggle(user.id)} aria-label={"Seleccionar a " + user.full_name} /></td>}
                  <td>
                    <div className="card-header">
                      <Avatar name={user.full_name || user.email} size="sm" />
                      <div className="card-title">
                        <b>{user.full_name}</b>
                        <span className="muted-small">{user.email}</span>
                      </div>
                    </div>
                  </td>
                  <td data-label="Cargo">{user.job_title || "—"}</td>
                  <td data-label="Rol">{formatDashboardRoleLabel(user.role_code)}</td>
                  <td data-label="Estado"><UserStatus active={user.is_active} /></td>
                  <td data-label="Último acceso"><DateLabel value={user.last_login_at} fallback="Sin accesos registrados" /></td>
                  <td><div className="panel-actions">{actionsFor(user, true)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={currentPage} pageSize={PAGE_SIZE} total={filteredCount} onChange={setPage} />
        </div>
      )}

        <Modal isOpen={createOpen} title="Nuevo usuario" onClose={() => setCreateOpen(false)}>
          <UserForm
            onCreated={(user) => {
              if (user.role_code === "collaborator") {
                void queryClient.invalidateQueries({ queryKey: QK.collaborators() });
              }
              queryClient.setQueryData(QK.users(), (current?: DashboardUser[]) =>
                current ? [...current, user] : [user]
              );
              setCreateOpen(false);
            }}
          />
        </Modal>
        <Modal isOpen={editOpen && !!editingUser} title="Editar usuario" onClose={closeEdit}>
          {editingUser ? (
            <form className="entity-form" onSubmit={handleSubmitEdit(handleSaveEdit)}>
              <label className="form-field">Nombre completo *
                <input {...registerEdit("fullName")} required aria-invalid={!!editErrors.fullName} />
                {editErrors.fullName && <span className="form-error">{editErrors.fullName.message}</span>}
              </label>
              <label className="form-field">Cargo (opcional)
              <select {...registerEdit("jobTitle")}>
                <option value="">Selecciona un cargo</option>
                {JOB_TITLE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              </label>
              {editJobTitleValue === "Otro" ? <input aria-label="Especifica el cargo" placeholder="Especifica el cargo" {...registerEdit("customJobTitle")} /> : null}
              {isSuperAdmin && (
                <select aria-label="Cambiar rol" value={editRole} onChange={(e) => setEditRole(e.target.value)}>
                  <option value="">Mantener rol actual · {formatDashboardRoleLabel(editingUser.role_code)}</option>
                  {EDIT_ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              )}
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={!!editActiveValue}
                  onChange={(e) => setEditValue("isActive", e.target.checked, { shouldDirty: true })}
                />
                <span className="toggle-track"><span className="toggle-thumb" /></span>
                <span style={{ fontSize: "0.85rem", color: editActiveValue ? "var(--success)" : "var(--muted)" }}>
                  {editActiveValue ? "Usuario activo" : "Usuario inactivo"}
                </span>
              </label>
              {firstEditError && !editErrors.fullName ? <p role="alert" className="form-error">{firstEditError}</p> : null}
              <div className="panel-actions">
                <Button type="submit" loading={editSubmitting}>Guardar cambios</Button>
                <a className="button button-ghost button-sm" href={`/dashboard/audit?entity_type=users&entity_id=${editingUser.id}`} target="_blank" rel="noreferrer" title="Ver historial de auditoría">
                  Ver auditoría <ExternalLink size={16} aria-hidden="true" />
                </a>
                <button className="button button-ghost" type="button" onClick={closeEdit}>
                  Cancelar
                </button>
              </div>
            </form>
          ) : null}
        </Modal>
        {ownCodesOpen && <BackupCodes close={() => setOwnCodesOpen(false)} />}
        {recoveryUser && <EnlaceClave user={recoveryUser} manual onClose={() => setRecoveryUser(null)} />}
        <Modal isOpen={viewOpen && !!viewUser} title="Detalle de usuario" onClose={closeView}>
          {viewUser ? (
            <div className="card-meta">
              <div className="col-span-full card-header">
                <Avatar name={viewUser.full_name || viewUser.email} size="xl" />
                <EnlaceClave key={viewUser.id} user={viewUser} manual={isSuperAdmin} />
              </div>
              <div>
                <span className="card-label">Nombre</span>
                <span>{viewUser.full_name}</span>
              </div>
              <div>
                <span className="card-label">Email</span>
                <span>{viewUser.email}</span>
              </div>
              <div>
                <span className="card-label">Rol</span>
                <span>{formatDashboardRoleLabel(viewUser.role_code)}</span>
              </div>
              <div>
                <span className="card-label">Acceso</span>
                <span>{getAccessLabel(viewUser.role_code)}</span>
              </div>
              <div>
                <span className="card-label">Cargo</span>
                <span>{viewUser.job_title || "Sin cargo"}</span>
              </div>
              <div>
                <span className="card-label">Estado</span>
                <span>{viewUser.is_active ? "Activo" : "Inactivo"}</span>
              </div>
              <div>
                <span className="card-label">Creado</span>
                <span><DateLabel value={viewUser.created_at} /></span>
              </div>
              <div>
                <span className="card-label">Actualizado</span>
                <span><DateLabel value={viewUser.updated_at} /></span>
              </div>
            </div>
          ) : null}
        </Modal>
    </section>
  );
}

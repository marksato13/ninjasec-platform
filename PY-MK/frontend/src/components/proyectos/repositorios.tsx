"use client";

import { ConMarca, MarcaIcono } from "@/components/ui/marca-icono";
import { marcaPorNombre, normalizarMarca } from "@/lib/marcas";

import { type FormEvent, useState } from "react";
import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, FolderGit2, KeyRound, Pencil, Plus, Trash2, X } from "lucide-react";

import {
  answerRepositoryAccess, createProjectRepository, deleteProjectRepository, getProjectRepositories,
  getRepositoryAccessRequests, getRepositoryStructures, requestRepositoryAccess, updateProjectRepository,
  type PedidoAcceso, type RepositorioProyecto, type RepositoryStructure,
} from "@/lib/api";
import { confirmAction, notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser, isAdminRole } from "@/lib/auth";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { WORKFLOW_PHASE_LABELS, WORKFLOW_PHASES } from "@/lib/labels";
import { QK } from "@/lib/query-keys";

const iconButton = "button button-ghost button-icon !min-h-11 !w-11";
const roleLabels: Record<string, string> = {
  lider: "Líder", backend: "Backend", frontend: "Frontend", devops: "DevOps",
  qa: "QA", cliente: "Cliente", redes: "Redes", seguridad: "Seguridad",
};

type RepositoryDialog = { mode: "view" | "edit" | "access"; repository: RepositorioProyecto } | { mode: "create" };
const accessLabels: Record<PedidoAcceso["status"], string> = {
  pendiente: "Acceso pedido", concedido: "Acceso concedido", rechazado: "Acceso rechazado",
};
type StructureCatalog = { data?: RepositoryStructure[]; isLoading: boolean; isError: boolean };

async function refreshRepositoryQueries(client: QueryClient, projectId: number, userId?: number) {
  const keys: (readonly unknown[])[] = [
    QK.projectRepositories(projectId), QK.repositoryAccess(projectId),
    QK.tracking(projectId), QK.trackingPhases(projectId),
  ];
  // El avance en vivo y los issues dependen de quién inició el cambio.
  if (userId != null && userId === getStoredUser()?.id) {
    keys.push(
      [...QK.trackingPhases(projectId), "github", userId],
      QK.myGitHubTasks(userId), QK.teamGitHubTasks(projectId, userId),
    );
  }
  await Promise.all(keys.map((queryKey) =>
    client.invalidateQueries({ queryKey, exact: true, refetchType: "active" })
  ));
}

/** Dónde se trabaja el proyecto. El sistema, con sus entornos, se registra al entregarlo. */
export function RepositoriosProyecto({ projectId }: { projectId: number }) {
  const client = useQueryClient();
  const admin = isAdminRole(getStoredUser()?.role ?? "");
  const [dialog, setDialog] = useState<RepositoryDialog | null>(null);
  const repositories = useQuery({
    queryKey: QK.projectRepositories(projectId),
    queryFn: () => getProjectRepositories(projectId),
  });
  const catalog = useQuery({
    queryKey: QK.repositoryStructures(),
    queryFn: getRepositoryStructures,
    enabled: (admin && (dialog?.mode === "create" || dialog?.mode === "edit"))
      || !!repositories.data?.some((repository) => repository.template_code),
  });

  const access = useQuery({
    queryKey: QK.repositoryAccess(projectId),
    queryFn: () => getRepositoryAccessRequests(projectId),
    enabled: !!repositories.data?.length,
  });
  const answer = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "concedido" | "rechazado" }) => answerRepositoryAccess(projectId, id, status),
    onSuccess: (pedido) => {
      notifySuccess(pedido.status === "concedido" ? "Acceso marcado como concedido" : "Pedido rechazado");
      return client.invalidateQueries({ queryKey: QK.repositoryAccess(projectId) });
    },
    onError: (error) => notifyError("No se pudo responder", error.message),
  });
  const myId = getStoredUser()?.id;
  const pending = admin ? (access.data ?? []).filter((pedido) => pedido.status === "pendiente") : [];

  const unlink = useMutation({
    mutationFn: (id: number) => deleteProjectRepository(projectId, id),
    onMutate: () => getStoredUser()?.id,
    onSuccess: (_data, _id, userId) => refreshRepositoryQueries(client, projectId, userId),
    onError: (error) => notifyError("No se pudo quitar", error.message),
  });

  async function confirmUnlink(repository: RepositorioProyecto) {
    if (await confirmAction({
      title: "Quitar repositorio",
      text: `${repository.name}. Solo se quita el enlace.`,
      confirmText: "Quitar",
    })) unlink.mutate(repository.id);
  }

  return (
    <article className="panel min-w-0">
      <div className="panel-head">
        <h3>Repositorios</h3>
        {admin && (
          <button className="button button-primary !min-h-11" type="button" onClick={() => setDialog({ mode: "create" })}>
            <Plus size={16} aria-hidden="true" /> Añadir
          </button>
        )}
      </div>
      {repositories.isLoading ? <p className="muted-small" role="status">Cargando repositorios…</p>
        : repositories.isError ? <p className="form-error" role="alert">No se pudieron cargar. {repositories.error.message}</p>
        : repositories.data?.length ? (
          <ul className="m-0 grid list-none gap-3 p-0">
            {repositories.data.map((repository) => {
              const structure = catalog.data?.find((item) => item.code === repository.template_code);
              const mine = access.data?.find((pedido) => pedido.repository_id === repository.id && pedido.requested_by === myId);
              return (
                <li key={repository.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] p-3">
                  <div className="flex min-w-0 grow basis-48 items-start gap-2 [overflow-wrap:anywhere]">
                    <FolderGit2 size={18} aria-hidden="true" className="mt-3 flex-none" />
                    <div className="min-w-0">
                      <a className="inline-grid min-h-11 content-center underline" href={repository.url} target="_blank" rel="noopener noreferrer">
                        <span><ConMarca nombre={repository.name} url={repository.url} size={14} /> <ExternalLink size={12} aria-hidden="true" className="inline" /></span>
                        <span className="sr-only"> (se abre en otra pestaña)</span>
                      </a>
                      <span className="muted-small block [overflow-wrap:anywhere]">{repository.url.replace("https://", "")}</span>
                      <div className="muted-small mt-1">{structure ? <NombreEstructura nombre={structure.name} stack={structure.stack} /> : repository.template_code ?? "Sin estructura asignada"}</div>
                      {mine && <span className="tag mt-1">{accessLabels[mine.status]}</span>}
                    </div>
                  </div>
                  <div className="panel-actions">
                    <button className="button button-secondary !min-h-11" type="button" aria-label={`Ver estructura de ${repository.name}`} onClick={() => setDialog({ mode: "view", repository })}>
                      Ver estructura
                    </button>
                    {mine?.status !== "pendiente" && (
                      <button className="button button-ghost !min-h-11" type="button" aria-label={`Pedir acceso a ${repository.name}`} onClick={() => setDialog({ mode: "access", repository })}>
                        <KeyRound size={16} aria-hidden="true" /> Pedir acceso
                      </button>
                    )}
                    {admin && (
                      <>
                        <button className={iconButton} type="button" title="Editar nombre, enlace y estructura" aria-label={`Editar nombre, enlace y estructura de ${repository.name}`} onClick={() => setDialog({ mode: "edit", repository })}>
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button className={iconButton} type="button" title="Quitar enlace" aria-label={`Quitar enlace de ${repository.name}`} disabled={unlink.isPending} onClick={() => confirmUnlink(repository)}>
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <EmptyState icon={FolderGit2} title="Sin repositorios" />}
      {pending.length > 0 && (
        <section className="mt-4 grid gap-2" aria-label="Pedidos de acceso pendientes">
          <h4 className="font-semibold">Pedidos de acceso</h4>
          <p className="muted-small">Invita a la persona en GitHub y luego márcalo como concedido.</p>
          <ul className="m-0 grid list-none gap-2 p-0">
            {pending.map((pedido) => {
              const repository = repositories.data?.find((item) => item.id === pedido.repository_id);
              return (
                <li key={pedido.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] p-3 [overflow-wrap:anywhere]">
                  <div className="min-w-0 grow basis-48">
                    <strong>{pedido.requester_name ?? "Por completar"}</strong> pide {repository?.name ?? "un repositorio"}
                    <span className="muted-small block">GitHub: <code>{pedido.github_user}</code>{pedido.note ? ` · ${pedido.note}` : ""}</span>
                  </div>
                  <div className="panel-actions">
                    <button className="button button-secondary !min-h-11" type="button" disabled={answer.isPending} onClick={() => answer.mutate({ id: pedido.id, status: "concedido" })}>
                      <Check size={16} aria-hidden="true" /> Concedido
                    </button>
                    <button className="button button-ghost !min-h-11" type="button" disabled={answer.isPending} onClick={() => answer.mutate({ id: pedido.id, status: "rechazado" })}>
                      <X size={16} aria-hidden="true" /> Rechazar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {dialog?.mode === "view" && (
        <StructureDetails repository={dialog.repository} catalog={catalog} onClose={() => setDialog(null)} />
      )}
      {dialog?.mode === "access" && (
        <AccessRequest projectId={projectId} repository={dialog.repository} onClose={() => setDialog(null)} />
      )}
      {admin && (dialog?.mode === "create" || dialog?.mode === "edit") && (
        <RepositoryEditor projectId={projectId} repository={dialog.mode === "edit" ? dialog.repository : undefined} catalog={catalog} onClose={() => setDialog(null)} />
      )}
    </article>
  );
}

function RepositoryEditor({ projectId, repository, catalog, onClose }: {
  projectId: number;
  repository?: RepositorioProyecto;
  catalog: StructureCatalog;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [name, setName] = useState(repository?.name ?? "");
  const [url, setUrl] = useState(repository?.url ?? "");
  const [structureCode, setStructureCode] = useState(repository?.template_code ?? "");
  const currentCode = repository?.template_code;
  const save = useMutation({
    onMutate: () => getStoredUser()?.id,
    mutationFn: () => {
      const data = { name: name.trim(), template_code: structureCode || null };
      return repository
        ? updateProjectRepository(projectId, repository.id, { ...data, url: url.trim() })
        : createProjectRepository(projectId, { ...data, url: url.trim() });
    },
    onSuccess: (_data, _variables, userId) => {
      notifySuccess(repository ? "Repositorio actualizado" : "Repositorio añadido");
      onClose();
      return refreshRepositoryQueries(client, projectId, userId);
    },
  });
  const close = () => { if (!save.isPending) onClose(); };

  return (
    <Modal isOpen title={repository ? "Editar repositorio" : "Añadir repositorio"} onClose={close}>
      <form className="entity-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!save.isPending) save.mutate();
      }}>
        <fieldset className="grid min-w-0 grid-cols-1 gap-3" disabled={save.isPending}>
          <label>Nombre
            <input className="min-h-11" value={name} required minLength={2} maxLength={80} onChange={(event) => setName(event.target.value)} />
          </label>
          {(
            <label>Dirección
              <input className="min-h-11" type="url" value={url} required maxLength={500} pattern="https://.+" placeholder="https://github.com/…" onChange={(event) => setUrl(event.target.value)} />
            </label>
          )}
          <label>Estructura
            <select className="min-h-11 min-w-0" value={structureCode} onChange={(event) => setStructureCode(event.target.value)}>
              <option value="">Sin estructura</option>
              {currentCode && !catalog.data?.some((item) => item.code === currentCode) && (
                <option value={currentCode}>{currentCode}</option>
              )}
              {catalog.data?.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
            {catalog.isLoading ? <span className="muted-small" role="status">Cargando estructuras…</span>
              : catalog.isError ? <span className="form-error" role="alert">No se pudo cargar el catálogo de estructuras.</span>
              : !catalog.data?.length ? <span className="muted-small">El catálogo está vacío.</span> : null}
          </label>
        </fieldset>
        {save.isError && <p className="form-error" role="alert">{save.error.message}</p>}
        <div className="panel-actions">
          <button className="button button-primary !min-h-11" type="submit" disabled={save.isPending || name.trim().length < 2}>
            {save.isPending ? "Guardando…" : repository ? "Guardar" : "Añadir"}
          </button>
          <button className="button button-ghost !min-h-11" type="button" disabled={save.isPending} onClick={close}>Cancelar</button>
        </div>
      </form>
    </Modal>
  );
}

function StructureDetails({ repository, catalog, onClose }: {
  repository: RepositorioProyecto;
  catalog: StructureCatalog;
  onClose: () => void;
}) {
  const structure = catalog.data?.find((item) => item.code === repository.template_code);

  return (
    <Modal isOpen title={`Estructura de ${repository.name}`} onClose={onClose}>
      <div className="grid gap-4 text-sm [overflow-wrap:anywhere]">
        <p className="muted-small">Esta guía muestra la estructura esperada. El contenido real se consulta en el repositorio.</p>
        {!repository.template_code ? <p className="muted-small">Sin estructura asignada.</p>
          : catalog.isLoading ? <p className="muted-small" role="status">Cargando estructura…</p>
          : catalog.isError ? <p className="form-error" role="alert">No se pudo cargar la estructura.</p>
          : !structure ? <p className="muted-small">La estructura asignada ya no está en el catálogo.</p>
          : (
            <>
              <div>
                <h4 className="font-semibold">{structure.name} · v{structure.version}</h4>
                <p className="muted-small">{structure.summary}</p>
              </div>
              {structure.folders.length === 0 && <p className="muted-small">Sin rutas en esta estructura.</p>}
              {WORKFLOW_PHASES.map((phase) => {
                const folders = structure.folders.filter((folder) => folder.phase === phase);
                if (!folders.length) return null;
                return (
                  <section key={phase} className="grid gap-2">
                    <h5 className="font-semibold">{WORKFLOW_PHASE_LABELS[phase]}</h5>
                    <ul className="m-0 grid list-none gap-2 p-0">
                      {folders.map((folder) => (
                        <li key={folder.path} className="min-w-0 rounded-xl border border-[var(--line)] p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="min-w-0 font-semibold">{folder.path}</code>
                            <span className="tag">{folder.required ? "Obligatoria" : "Opcional"}</span>
                          </div>
                          <p className="mt-1">{folder.purpose}</p>
                          <p className="muted-small"><strong>Roles</strong> · {folder.roles.map((role) => roleLabels[role] ?? role).join(", ") || "Sin roles asignados"}</p>
                          {folder.example && <p className="muted-small"><strong>Ejemplo</strong> · <code>{folder.example}</code></p>}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </>
          )}
      </div>
    </Modal>
  );
}

function NombreEstructura({ nombre, stack }: { nombre: string; stack: string[] }) {
  const etiqueta = ` ${normalizarMarca(nombre)} `;
  const marcas = new Set(stack
    .filter((tech) => tech.trim() && etiqueta.includes(` ${normalizarMarca(tech)} `))
    .map(marcaPorNombre));

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      {[...marcas].map((marca) => marca && marca.categoria !== "norma" && marca.categoria !== "servicio" && (
        <MarcaIcono key={marca.slug} nombre={marca.nombre} marca={marca} size={13} iniciales={false} decorativo />
      ))}
      <span className="min-w-0 [overflow-wrap:anywhere]">{nombre}</span>
    </span>
  );
}

function AccessRequest({ projectId, repository, onClose }: {
  projectId: number;
  repository: RepositorioProyecto;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [githubUser, setGithubUser] = useState("");
  const [note, setNote] = useState("");
  const send = useMutation({
    mutationFn: () => requestRepositoryAccess(projectId, repository.id, { github_user: githubUser.trim(), note: note.trim() || undefined }),
    onSuccess: () => {
      notifySuccess("Pedido enviado", "Un admin te invitará en GitHub.");
      onClose();
      return client.invalidateQueries({ queryKey: QK.repositoryAccess(projectId) });
    },
  });
  const close = () => { if (!send.isPending) onClose(); };

  return (
    <Modal isOpen title={`Pedir acceso a ${repository.name}`} onClose={close}>
      <form className="entity-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!send.isPending) send.mutate();
      }}>
        <p className="muted-small">Si el repositorio no te abre, pide acceso. Un admin te invita en GitHub y te avisa aquí.</p>
        <fieldset className="grid min-w-0 grid-cols-1 gap-3" disabled={send.isPending}>
          <label>Tu usuario de GitHub
            <input className="min-h-11" value={githubUser} required maxLength={40} autoComplete="username" placeholder="tu-usuario"
              onChange={(event) => setGithubUser(event.target.value)} />
          </label>
          <label>Para qué lo necesitas (opcional)
            <textarea className="min-h-20" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} />
          </label>
        </fieldset>
        {send.isError && <p className="form-error" role="alert">{send.error.message}</p>}
        <div className="panel-actions">
          <button className="button button-primary !min-h-11" type="submit" disabled={send.isPending || !githubUser.trim()}>
            {send.isPending ? "Enviando…" : "Pedir acceso"}
          </button>
          <button className="button button-ghost !min-h-11" type="button" disabled={send.isPending} onClick={close}>Cancelar</button>
        </div>
      </form>
    </Modal>
  );
}

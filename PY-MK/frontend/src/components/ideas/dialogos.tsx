"use client";

import { ProjectVisibility } from "@/components/proyectos/project-visibility";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Copy, FolderPlus, Plus, RotateCcw } from "lucide-react";

import {
  convertIdea, createIdea, getAreas, getClients, getMisLineas, getProjectTypes, getServices, updateIdea,
  type EstadoIdea, type Idea,
} from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { useCommercialAccess } from "@/components/commercial/access";
import { Modal } from "@/components/ui/modal";
import { ConMarca } from "@/components/ui/marca-icono";
import { QK } from "@/lib/query-keys";

import { promptPara, stackDe, sumarAlStack } from "./sugerencias";

export const ESTADOS_IDEA: Record<EstadoIdea, string> = {
  new: "Nueva", evaluating: "En evaluación", ready: "Lista para proponer", discarded: "Descartada",
};

const num = (v: string) => (v ? Number(v) : null);
const fallo = (titulo: string) => (e: unknown) => notifyError(titulo, e instanceof Error ? e.message : undefined);

export function DialogoIdea({ idea, onClose }: { idea?: Idea; onClose: () => void }) {
  const qc = useQueryClient();
  const { viewer, canRead } = useCommercialAccess();
  const superAdmin = viewer.role === "super_admin";
  const showServices = canRead("services");
  const { data: lineas = [] } = useQuery({ queryKey: QK.misLineas(), queryFn: getMisLineas });
  const { data: servicios = [] } = useQuery({ queryKey: QK.services(), queryFn: getServices, enabled: showServices });
  const [f, setF] = useState({
    title: idea?.title ?? "", problem: idea?.problem ?? "", stack: idea?.stack ?? "",
    status: idea?.status ?? ("new" as EstadoIdea),
    line: idea?.line_id ? String(idea.line_id) : "", service: idea?.service_id ? String(idea.service_id) : "",
  });
  const linea = lineas.find((l) => String(l.id) === f.line);
  const m = useMutation({
    mutationFn: () => {
      const d = {
        title: f.title, problem: f.problem.trim() || null, stack: f.stack.trim() || null,
        status: f.status, line_id: num(f.line),
      };
      if (idea) return updateIdea(idea.id, showServices ? { ...d, service_id: num(f.service) } : d);
      return createIdea({ ...d, prompt: null, service_id: showServices ? num(f.service) : null });
    },
    onSuccess: () => {
      notifySuccess("Idea guardada");
      void qc.invalidateQueries({ queryKey: QK.ideas() });
      onClose();
    },
    onError: fallo("No se pudo guardar"),
  });
  const poner = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  return (
    <Modal isOpen title={idea ? "Editar idea" : "Nueva idea"} onClose={onClose}>
      <form className="entity-form" onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }}>
        <label>Nombre<input value={f.title} required minLength={3} maxLength={160} onChange={(e) => poner("title", e.target.value)} /></label>
        <label>Qué problema resuelve<textarea rows={3} maxLength={1000} value={f.problem} onChange={(e) => poner("problem", e.target.value)} /></label>
        <div className="form-grid form-grid--2">
          <label>Línea
            <select value={f.line} required={!superAdmin && !!idea?.line_id} onChange={(e) => poner("line", e.target.value)}>
              <option value="">{superAdmin ? "La del servicio, o ninguna" : "Elegir sola"}</option>
              {idea?.line_id && !lineas.some((l) => l.id === idea.line_id) ? <option value={idea.line_id}>Línea actual</option> : null}
              {lineas.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          {showServices && <label>Servicio
            <select value={f.service} onChange={(e) => poner("service", e.target.value)}>
              <option value="">Por definir</option>
              {servicios.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </label>}
          <label>Estado
            <select value={f.status} onChange={(e) => poner("status", e.target.value)}>
              {Object.entries(ESTADOS_IDEA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <label>Tecnologías<input value={f.stack} maxLength={500} placeholder="Separadas por comas" onChange={(e) => poner("stack", e.target.value)} /></label>
        {linea ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label={`Tecnologías sugeridas para ${linea.name}`}>
            {stackDe(linea).map((x) => (
              <button key={x} className="button button-ghost button-sm" type="button" disabled={sumarAlStack(f.stack, x).length > 500} onClick={() => poner("stack", sumarAlStack(f.stack, x))}>
                <Plus size={12} aria-hidden="true" /> <ConMarca nombre={x} size={14} />
              </button>
            ))}
          </div>
        ) : <p className="muted-small">Elige una línea para ver tecnologías sugeridas.</p>}
        <div className="panel-actions">
          <button className="button button-primary" type="submit" disabled={m.isPending}>{m.isPending ? "Guardando…" : "Guardar"}</button>
          <button className="button button-ghost" type="button" onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </Modal>
  );
}

export function DialogoPrompt({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const qc = useQueryClient();
  const { canWrite, canRead } = useCommercialAccess();
  const showServices = canRead("services");
  const readOnly = !canWrite("ideas") || !!idea.project_id;
  const lineas = useQuery({ queryKey: QK.misLineas(), queryFn: getMisLineas });
  const servicios = useQuery({ queryKey: QK.services(), queryFn: getServices, enabled: showServices });
  const propuesto = promptPara({
    ...idea, linea: lineas.data?.find((l) => l.id === idea.line_id), servicio: showServices ? servicios.data?.find((s) => s.id === idea.service_id)?.title : undefined,
  });
  const [editado, setEditado] = useState<string | null>(idea.prompt);
  const texto = editado ?? propuesto;
  const m = useMutation({
    mutationFn: () => updateIdea(idea.id, { prompt: editado?.trim() || null }),
    onSuccess: () => {
      notifySuccess("Prompt guardado");
      void qc.invalidateQueries({ queryKey: QK.ideas() });
      onClose();
    },
    onError: fallo("No se pudo guardar"),
  });
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      notifySuccess("Prompt copiado");
    } catch {
      notifyError("No se pudo copiar", "Selecciona el texto y cópialo a mano.");
    }
  }
  return (
    <Modal isOpen title="Prompt para investigar con Claude" onClose={onClose}>
      <div className="entity-form">
        <p className="muted-small">Se copia fuera de la plataforma: no escribas datos de clientes.</p>
        <label>Prompt<textarea rows={16} maxLength={4000} value={texto} readOnly={readOnly} onChange={(e) => setEditado(e.target.value)} /></label>
        <div className="panel-actions">
          <button className="button button-primary" type="button" onClick={copiar}><Copy size={14} aria-hidden="true" /> Copiar</button>
          {readOnly ? null : (
            <>
              <button className="button button-secondary" type="button" disabled={m.isPending || (editado ?? null) === idea.prompt} onClick={() => m.mutate()}>Guardar cambios</button>
              {editado !== null ? (
                <button className="button button-ghost" type="button" onClick={() => setEditado(null)}><RotateCcw size={14} aria-hidden="true" /> Volver al propuesto</button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function DialogoConvertir({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const showClients = useCommercialAccess().canRead("clients");
  const [summary, setSummary] = useState<string | null>("");
  const [repo, setRepo] = useState("");
  const { data: tipos = [] } = useQuery({ queryKey: QK.projectTypes(), queryFn: () => getProjectTypes() });
  const { data: servicios = [] } = useQuery({ queryKey: QK.services(), queryFn: getServices });
  const { data: areas = [] } = useQuery({ queryKey: QK.areas(), queryFn: () => getAreas() });
  const { data: clientes = [] } = useQuery({ queryKey: QK.clients(), queryFn: () => getClients(), enabled: showClients });
  const [f, setF] = useState({ name: idea.title, tipo: "", service: idea.service_id ? String(idea.service_id) : "", area: "", client: "" });
  const poner = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const m = useMutation({
    mutationFn: () => convertIdea(idea.id, {
      admin_summary: summary, repository_url: repo.trim() || null,
      name: f.name, project_type_id: Number(f.tipo), service_id: num(f.service), area_id: num(f.area), client_id: showClients ? num(f.client) : null,
    }),
    onSuccess: (r) => {
      notifySuccess("Proyecto creado");
      void qc.invalidateQueries({ queryKey: QK.ideas() });
      void qc.invalidateQueries({ queryKey: QK.projects() });
      onClose();
      if (r.project_id) router.push(`/dashboard/projects/${r.project_id}`);
    },
    onError: fallo("No se pudo convertir"),
  });
  return (
    <Modal isOpen title="Convertir en proyecto" onClose={onClose}>
      <form className="entity-form" onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }}>
        <p className="muted-small">El proyecto comienza en planificación. La idea quedará vinculada en modo de lectura.</p>
        <label>Nombre<input value={f.name} required minLength={3} maxLength={160} onChange={(e) => poner("name", e.target.value)} /></label>
        <div className="form-grid form-grid--2">
          <label>Tipo
            <select required value={f.tipo} onChange={(e) => poner("tipo", e.target.value)}>
              <option value="">Elige</option>
              {tipos.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label>Servicio
            <select required value={f.service} onChange={(e) => poner("service", e.target.value)}>
              <option value="">Elige</option>
              {servicios.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </label>
          <label>Área
            <select value={f.area} onChange={(e) => poner("area", e.target.value)}>
              <option value="">La del servicio</option>
              {areas.filter((x) => x.is_active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          {showClients && <label>Cliente
            <select value={f.client} onChange={(e) => poner("client", e.target.value)}>
              <option value="">Sin cliente (interno)</option>
              {clientes.map((x) => <option key={x.id} value={x.id}>{x.company_name}</option>)}
            </select>
          </label>}
        </div>
        <label>
          Repositorio de GitHub (opcional)
          <input type="url" maxLength={500} value={repo} onChange={event => setRepo(event.target.value)}
            placeholder="https://github.com/propietario/repositorio" aria-describedby="repo-hint" />
        </label>
        <p className="muted-small" id="repo-hint">Al vincularlo quedarás como responsable. El Centro de mando consultará sus hitos si la aplicación de GitHub tiene acceso.</p>
        <ProjectVisibility summary={summary} onChange={setSummary} />
        <div className="panel-actions">
          <button className="button button-primary" type="submit" disabled={m.isPending}>
            <FolderPlus size={14} aria-hidden="true" /> {m.isPending ? "Creando…" : "Crear proyecto"}
          </button>
          <button className="button button-ghost" type="button" onClick={onClose}>Cancelar</button>
        </div>
      </form>
    </Modal>
  );
}

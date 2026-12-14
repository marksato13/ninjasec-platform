import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderKanban } from "lucide-react";
import { getProjects, getTicketProject, linkTicketProject } from "@/lib/api/projects";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { QK } from "@/lib/query-keys";

type Props = { ticketId: number; clientId: number };

export function IncidentProject(props: Props) {
  const { nivelDeRuta } = useMiAcceso();
  if (nivelDeRuta("/dashboard/mis-tareas") !== "write" || nivelDeRuta("/dashboard/support-tickets") !== "write") {
    return null;
  }
  return <ProjectPicker {...props} />;
}

function ProjectPicker({ ticketId, clientId }: Props) {
  const cache = useQueryClient();
  const key = QK.ticketProject(ticketId);
  const [selection, setSelection] = useState(0);
  const link = useQuery({ queryKey: key, queryFn: () => getTicketProject(ticketId), retry: false });
  const projects = useQuery({
    queryKey: QK.projects(), queryFn: getProjects,
    enabled: link.isSuccess && link.data.project_id === null,
  });
  const connect = useMutation({
    mutationFn: (projectId: number) => linkTicketProject(ticketId, projectId),
    onSuccess: async (result) => {
      cache.setQueryData(key, result);
      if (result.project_id !== null) await Promise.all([
        cache.invalidateQueries({ queryKey: QK.taskEvidence(result.project_id) }),
        cache.invalidateQueries({ queryKey: QK.linkedTasks("ticket", ticketId) }),
      ]);
    },
    onError: () => { void link.refetch(); },
  });
  if (link.isPending) return <p role="status">Consultando proyecto…</p>;
  if (link.isError) return (
    <p role="alert">No se pudo comprobar el proyecto.{" "}
      <button type="button" className="button button-ghost" onClick={() => void link.refetch()}>Reintentar</button>
    </p>
  );
  if (link.data.project_id !== null) return (
    <p role="status" className="flex items-start gap-2 [overflow-wrap:anywhere]">
      <FolderKanban size={18} aria-hidden="true" className="shrink-0" />
      Proyecto #{link.data.project_id} · {link.data.project_name}
    </p>
  );
  const eligible = projects.data?.filter(item => item.client_id === clientId) ?? [];
  const selected = eligible.find(item => item.id === selection);
  return (
    <fieldset className="grid min-w-0 gap-2" disabled={connect.isPending || link.isFetching}>
      <legend className="font-semibold">Proyecto de la incidencia</legend>
      {projects.isPending ? <p role="status">Buscando proyectos del cliente…</p> : projects.isError ? (
        <p role="alert">No se pudieron cargar los proyectos.{" "}
          <button type="button" className="button button-ghost" onClick={() => void projects.refetch()}>Reintentar</button>
        </p>
      ) : eligible.length === 0 ? <p className="muted-small">Sin proyectos disponibles para este cliente.</p> : (
        <>
          <select className="input min-w-0" aria-label="Proyecto de la incidencia" value={selected?.id ?? ""}
            onChange={event => { setSelection(Number(event.target.value)); connect.reset(); }}>
            <option value="">Elige un proyecto del cliente</option>
            {eligible.map(item => <option key={item.id} value={item.id}>#{item.id} · {item.name}</option>)}
          </select>
          {selected && <>
            <p className="muted-small [overflow-wrap:anywhere]">
              El ticket #{ticketId} quedará disponible al editar las tareas de {selected.name}. El vínculo es permanente.
            </p>
            <button type="button" className="button button-secondary justify-self-start"
              disabled={projects.isFetching} onClick={() => connect.mutate(selected.id)}>
              {connect.isPending ? "Vinculando…" : `Vincular al proyecto #${selected.id}`}
            </button>
          </>}
          {connect.isError && <p role="alert">No se pudo vincular. Revisa el proyecto y vuelve a intentarlo.</p>}
        </>
      )}
    </fieldset>
  );
}

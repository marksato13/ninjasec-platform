import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";

import { getLinkedTasks, type TaskEvidence } from "@/lib/api/projects";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { QK } from "@/lib/query-keys";

const labels: Record<string, string> = { pending: "Pendiente", in_progress: "En curso", done: "Hecha" };

export function LinkedTasks({ kind, id, expanded = false }: {
  kind: TaskEvidence["kind"]; id: number; expanded?: boolean;
}) {
  const { nivelDeRuta } = useMiAcceso();
  const access = nivelDeRuta("/dashboard/mis-tareas");
  if (access !== "write" && access !== "read") return null;
  return <TaskList kind={kind} id={id} expanded={expanded} />;
}

function TaskList({ kind, id, expanded }: { kind: TaskEvidence["kind"]; id: number; expanded: boolean }) {
  const query = useQuery({
    queryKey: QK.linkedTasks(kind, id),
    queryFn: () => getLinkedTasks(kind, id),
    enabled: expanded,
    retry: false,
  });
  return (
    <details open={expanded} className="min-w-0" onToggle={(event) => {
      if (!expanded && event.currentTarget.open && !query.isFetching) void query.refetch();
    }}>
      <summary className="cursor-pointer py-3 font-semibold text-[var(--primary)]">
        <ListChecks size={16} className="mx-1 inline" aria-hidden="true" />
        Tareas vinculadas
        <span className="sr-only"> al {kind === "ticket" ? "ticket" : "hallazgo"} #{id}</span>
      </summary>
      {query.isFetching ? <p role="status">Consultando tareas…</p> : query.isError ? (
        <p role="alert">No se pudieron consultar las tareas.{" "}
          <button className="button button-ghost" onClick={() => void query.refetch()} type="button">Reintentar</button>
        </p>
      ) : query.data?.length === 0 ? <p className="muted-small">Sin tareas vinculadas visibles para ti.</p> : (
        <ul>
          {query.data?.map(task => (
            <li key={task.id} className="border-l-2 border-[var(--primary)] pl-3">
              <Link className="block py-2 [overflow-wrap:anywhere] hover:underline"
                prefetch={false} href={`/dashboard/mis-tareas?tarea=${task.id}`}>
                <strong>Tarea #{task.id} · {task.title}</strong>
                <span className="muted-small block">{task.project_name} · {labels[task.status] ?? task.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

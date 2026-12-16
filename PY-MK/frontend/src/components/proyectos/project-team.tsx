import type { QueryClient, UseQueryResult } from "@tanstack/react-query";
import type { DashboardUser, ProjectMemberItem } from "@/lib/api";
import { QK } from "@/lib/query-keys";

export function availableUsers(users: DashboardUser[], members: ProjectMemberItem[]) {
  const assigned = new Set(members.map((member) => member.user_id));
  return users.filter((user) => user.is_active && user.role_code !== "client" && !assigned.has(user.id));
}

export function memberLabel(member: ProjectMemberItem) {
  return member.user_name?.trim() || `Usuario #${member.user_id}`;
}

export async function refreshProjectTeam(client: QueryClient, projectId: number) {
  await Promise.all([
    client.invalidateQueries({ queryKey: QK.projectMembers(projectId) }),
    client.invalidateQueries({ queryKey: ["project-members"] }),
  ]);
}

type TeamQuery = Pick<UseQueryResult, "isError" | "isFetching" | "refetch">;

export function TeamReadNotice({ query, resource = "el equipo" }: {
  query: TeamQuery;
  resource?: "el equipo" | "los equipos" | "las personas" | "el proyecto";
}) {
  if (!query.isError) return <p className="muted-small" role="status">Cargando {resource}…</p>;
  return (
    <div className="panel-actions" role="alert">
      <span className="form-error">Error al cargar {resource}.</span>
      <button type="button" className="button button-ghost" disabled={query.isFetching}
        onClick={() => void query.refetch()}>{query.isFetching ? "Reintentando…" : "Reintentar"}</button>
    </div>
  );
}

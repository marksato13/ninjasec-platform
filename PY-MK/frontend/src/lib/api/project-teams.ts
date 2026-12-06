import { request } from "./client";

export type ProjectTeam = { id: number; name: string };

export type ProjectTeamPreview = {
  preview_token: string;
  members: { user_id: number; name: string; status: "eligible" | "present" | "unavailable" }[];
  historical_conflict: boolean;
};

export type ProjectTeamConfirmation = {
  team_id: number;
  user_ids: number[];
  preview_token: string;
  request_id: string;
};

export function getProjectTeams() {
  return request<ProjectTeam[]>("/project-teams");
}

export function createProjectTeam(name: string, userIds: number[]) {
  return request<ProjectTeam>("/project-teams", {
    method: "POST",
    body: JSON.stringify({ name, user_ids: userIds }),
  });
}

export function previewProjectTeam(projectId: number, teamId: number) {
  return request<ProjectTeamPreview>(`/projects/${projectId}/team-preview`, {
    method: "POST",
    body: JSON.stringify({ team_id: teamId }),
  });
}

export function confirmProjectTeam(projectId: number, confirmation: ProjectTeamConfirmation) {
  return request<{ added_user_ids: number[] }>(`/projects/${projectId}/team-confirmation`, {
    method: "POST",
    body: JSON.stringify(confirmation),
  });
}

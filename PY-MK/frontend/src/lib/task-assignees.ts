import type { ProjectMemberItem } from "./api/projects";

export function assigneeLabel(userId: number, name?: string | null) {
  const label = name?.trim();
  return label ? `${label} · Usuario #${userId}` : `Usuario #${userId}`;
}

export function taskAssignees(members: ProjectMemberItem[], projectId: number, userId: number) {
  const seen = new Set([userId]);
  const options = [];
  for (const member of members) {
    if (member.project_id !== projectId || member.user_role_code !== "collaborator" || seen.has(member.user_id)) continue;
    seen.add(member.user_id);
    options.push({ userId: member.user_id, label: assigneeLabel(member.user_id, member.user_name) });
  }
  return options;
}

import type { ReactNode } from "react";
import type { DashboardUser } from "@/lib/api";
import { getAccessLabel, getStatusBadgeClass } from "@/lib/role-utils";
import { Avatar } from "./avatar";
import { DateLabel } from "./date-label";

export function UserStatus({ active }: { active: boolean }) {
  return <span className={"badge " + getStatusBadgeClass(active ? "active" : "inactive")}>{active ? "Activo" : "Inactivo"}</span>;
}

export function UserCard({ user, children }: { user: DashboardUser; children: ReactNode }) {
  return (
    <article className="card person-card">
      <div className="card-header">
        <Avatar name={user.full_name || user.email} size="lg" />
        <div className="card-title">
          <h3>{user.full_name}</h3>
          <span className="card-subtitle">{user.email}</span>
        </div>
        <div className="card-badges"><UserStatus active={user.is_active} /></div>
      </div>
      <dl className="card-meta">
        <div><dt className="card-label">Cargo</dt><dd>{user.job_title || "Sin cargo"}</dd></div>
        <div><dt className="card-label">Acceso</dt><dd>{getAccessLabel(user.role_code)}</dd></div>
        <div><dt className="card-label">Último acceso</dt><dd><DateLabel value={user.last_login_at} fallback="Sin accesos registrados" /></dd></div>
        <div><dt className="card-label">Creado</dt><dd><DateLabel value={user.created_at} /></dd></div>
      </dl>
      <div className="card-actions">{children}</div>
    </article>
  );
}

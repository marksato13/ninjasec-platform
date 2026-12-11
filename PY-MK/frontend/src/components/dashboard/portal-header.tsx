"use client";

import Link from "next/link";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { usePortalUser } from "./portal-guard";

function getInitials(name?: string | null) {
  if (!name) return "NS";
  const parts = name.split(" ").filter(Boolean);
  const initials = parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  return initials || "NS";
}

export function PortalHeader({ onToggleSidebar }: { onToggleSidebar?: () => void }) {
  const user = usePortalUser();
  const name = user.name || user.full_name || user.email;

  return (
    <header className="portal-header">
      <div className="portal-header__title">
        <h1>{user.role === "partner" ? "Portal de aliados" : "Portal de clientes"}</h1>
        <span style={{ color: "var(--muted)", fontSize: "0.8rem" }}>Ninja Tech</span>
      </div>

      <div className="portal-header__actions">
        {onToggleSidebar ? (
          <button className="sidebar-toggle" type="button" aria-label="Abrir menú" onClick={onToggleSidebar}>
            <span />
            <span />
            <span />
          </button>
        ) : null}
        <ThemeToggle />
        {user.role === "partner" ? (
          <span className="profile-chip">{name}</span>
        ) : (
          <Link className="button button-ghost profile-chip" href="/portal/profile">
            <span className="profile-avatar">{getInitials(name)}</span>
            <span className="profile-label">{name}</span>
          </Link>
        )}
      </div>
    </header>
  );
}

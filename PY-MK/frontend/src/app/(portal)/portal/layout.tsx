"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { PortalGuard, usePortalUser } from "@/components/dashboard/portal-guard";
import { PortalHeader } from "@/components/dashboard/portal-header";
import { PortalSidebar } from "@/components/dashboard/portal-sidebar";
import { KuroHelper } from "@/components/ui/kuro-helper";

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PortalGuard><PortalWorkspace>{children}</PortalWorkspace></PortalGuard>;
}

function PortalWorkspace({ children }: { children: ReactNode }) {
  const user = usePortalUser();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed] = useState(false);

  return (
    <main className={`admin-shell portal-shell-layout ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <PortalSidebar
        isOpen={sidebarOpen}
        isCollapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
      />
      <div className={`sidebar-overlay ${sidebarOpen ? "sidebar-overlay--visible" : ""}`} onClick={() => setSidebarOpen(false)} />
      <section className="workspace portal-workspace">
        <PortalHeader onToggleSidebar={() => setSidebarOpen(true)} />
        {children}
      </section>
      {user.role === "client" && <KuroHelper />}
    </main>
  );
}

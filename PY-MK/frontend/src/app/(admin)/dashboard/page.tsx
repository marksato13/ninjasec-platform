"use client";

import { useQuery } from "@tanstack/react-query";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { PersonalDashboard } from "@/components/dashboard/inicio/personal-dashboard";
import { getMe, getMisMenus } from "@/lib/api";
import { QK } from "@/lib/query-keys";

export default function DashboardPage() {
  const profile = useQuery({ queryKey: QK.me(), queryFn: getMe, retry: false });
  const menus = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, staleTime: 60_000, retry: false });
  if (profile.isError || menus.isError) return (
    <div className="state-panel" role="alert">
      No se pudo verificar tu acceso a Inicio.
      <button className="button" onClick={() => { void profile.refetch(); void menus.refetch(); }}>Reintentar</button>
    </div>
  );
  if (!profile.isSuccess || !menus.isSuccess) return <p role="status">Preparando tu panel…</p>;
  const viewer = profile.data;
  if (viewer.role !== menus.data.role || !menus.data.staff?.includes("/dashboard") ||
      menus.data.blocked.includes("/dashboard") || !["collaborator", "admin", "super_admin"].includes(viewer.role)) {
    return <p className="state-panel" role="alert">Inicio no está habilitado para tu perfil. Elige una sección del menú.</p>;
  }
  return viewer.role === "collaborator" ? <PersonalDashboard /> : <DashboardShell viewer={viewer} />;
}

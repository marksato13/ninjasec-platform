"use client";

import { useIsFetching, useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getAreas, getMisMenus, getProjects, type DashboardClient } from "@/lib/api";
import { clientInMode, listMode, listUrl } from "@/lib/dashboard-filters";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { mapaDeAreas } from "@/lib/lineas";
import { type Modo, useModo } from "@/lib/modo";
import { QK } from "@/lib/query-keys";

/** Leer desde la URL conserva la selección al volver con Atrás o Adelante. */
export function useDashboardList(statuses: readonly string[], fallback: string) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const preferred = useModo();
  const mode = listMode(preferred, params.get("line"));
  const current = params.get("status") ?? "";
  const { nivelDeRuta, cargado } = useMiAcceso();
  const fetchingAccess = useIsFetching({ queryKey: QK.myAccess() });
  const menus = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, staleTime: 60_000 });
  function canRead(route: string) {
    const level = nivelDeRuta(route);
    return cargado && menus.isSuccess && (level === "read" || level === "write")
      && (path === route || menus.data.staff?.includes(route) === true)
      && !menus.data.blocked.some(prefix => route === prefix || route.startsWith(prefix + "/"));
  }

  return {
    mode,
    localLine: mode !== preferred,
    status: statuses.includes(current) ? current : fallback,
    setStatus(value: string) {
      const next = listUrl(path, params.toString(), "status", value === fallback ? "" : value);
      router.push(next, { scroll: false });
    },
    clearLine() {
      router.push(listUrl(path, params.toString(), "line", ""), { scroll: false });
    },
    accessPending: menus.isPending || (!cargado && fetchingAccess > 0),
    canReadProjects: canRead("/dashboard/projects"),
    canReadClients: canRead("/dashboard/clients"),
    canReadServices: canRead("/dashboard/services"),
  };
}

export function useClientScope(clients: DashboardClient[], mode: Modo, canReadProjects: boolean) {
  const enabled = mode !== "todo" && canReadProjects;
  const projects = useQuery({ queryKey: QK.projects(), queryFn: getProjects, enabled });
  const areas = useQuery({ queryKey: QK.areas(), queryFn: getAreas, enabled });
  return {
    // Una consulta deshabilitada aún puede conservar datos en caché.
    matches: clientInMode(clients, enabled ? projects.data : undefined, mapaDeAreas(areas.data), mode),
    pending: enabled && (projects.isPending || areas.isPending),
    error: enabled && (projects.isError || areas.isError),
  };
}

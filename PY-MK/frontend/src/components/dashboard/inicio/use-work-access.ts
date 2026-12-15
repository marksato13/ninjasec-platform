"use client";

import { useQuery } from "@tanstack/react-query";
import { commercialScope } from "@/components/commercial/access";
import { getMe, getMiAcceso, getMisMenus } from "@/lib/api";
import { QK } from "@/lib/query-keys";
import { trainingDestination } from "./gestion";

/** La campana y el detalle comparten los permisos que ya consultó el panel. */
export function useWorkAccess() {
  const profile = useQuery({ queryKey: QK.me(), queryFn: getMe, retry: false, staleTime: 60_000 });
  const menus = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, retry: false, staleTime: 60_000 });
  const supervisor = profile.data?.role === "super_admin";
  const levels = useQuery({
    queryKey: QK.myAccess(), queryFn: getMiAcceso, enabled: profile.isSuccess && !supervisor,
    staleTime: 60_000, retry: false,
  });
  const error = profile.isError || menus.isError || (!supervisor && levels.isError);
  if (!profile.isSuccess || !menus.isSuccess || (!supervisor && !levels.isSuccess)) {
    return { error, access: null };
  }
  const { role } = profile.data;
  if (role !== menus.data.role || (!supervisor && role !== levels.data?.role)) {
    return { error: true, access: null };
  }
  const training = trainingDestination(role, menus.data, (route) => levels.data?.menus[route]);
  const path = "/dashboard/mis-ordenes";
  const level = levels.data?.menus[path];
  const assignedOnly = role === "collaborator" && (level === "read" || level === "write")
    && menus.data.staff?.includes(path) === true && !menus.data.blocked.some((p) => path === p || path.startsWith(p + "/"));
  return {
    error: false,
    access: { ...commercialScope(profile.data, menus.data, levels.data), assignedOnly, training },
  };
}

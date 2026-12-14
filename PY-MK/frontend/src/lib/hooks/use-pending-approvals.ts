"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";

import { getPendingApprovalsCount, type MisMenus } from "@/lib/api";
import type { AuthUser } from "@/lib/auth";
import { rutaDisponible } from "@/lib/capsulas";
import { QK } from "@/lib/query-keys";

export const TRAINING_PATH = "/dashboard/formacion";

export function usePendingApprovals(
  user: AuthUser | null,
  menus: Pick<UseQueryResult<MisMenus>, "isSuccess" | "isPlaceholderData" | "data">,
) {
  // El permiso delegado para validar certificaciones no incluye el total del equipo.
  const enabled = user?.role === "super_admin" && Number.isSafeInteger(user.id)
    && menus.isSuccess && !menus.isPlaceholderData && menus.data?.role === user.role
    && menus.data.staff?.includes(TRAINING_PATH) === true
    && !menus.data.blocked.includes(TRAINING_PATH) && rutaDisponible(TRAINING_PATH);

  const query = useQuery({
    // Validar invalida el prefijo común tras aprobar o rechazar.
    queryKey: [...QK.pendingApprovals(), enabled ? user.id : null],
    queryFn: getPendingApprovalsCount,
    enabled,
    gcTime: 0,
    retry: false,
  });

  // Una consulta deshabilitada o con error de actualización puede conservar datos.
  const count = enabled && query.isSuccess && !query.isPlaceholderData && !query.isFetching && !query.isPaused
    ? query.data?.pending : undefined;
  return {
    count: count !== undefined && Number.isSafeInteger(count) && count > 0 ? count : null,
    retry: enabled && query.isError ? query.refetch : null,
  };
}

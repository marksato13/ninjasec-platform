"use client";

import { useQuery } from "@tanstack/react-query";

import { getMiAcceso, type NivelAcceso } from "@/lib/api/accesos";
import { getStoredUser } from "@/lib/auth";
import { QK } from "@/lib/query-keys";

export function useMiAcceso() {
  const role = getStoredUser()?.role;
  const enabled = Boolean(role && role !== "client");
  const { data, isSuccess } = useQuery({
    queryKey: QK.myAccess(),
    queryFn: getMiAcceso,
    enabled,
    staleTime: 60_000,
    retry: false,
  });
  const access = enabled ? data : undefined;
  const isSuperAdmin = role === "super_admin" || access?.role === "super_admin";

  function nivelDeRuta(ruta: string): NivelAcceso | undefined {
    if (isSuperAdmin) return "write";
    if (!isSuccess || !access) return undefined;

    let longest = -1;
    let level: NivelAcceso | undefined;
    for (const [prefix, candidate] of Object.entries(access.menus)) {
      if (prefix.length > longest && (ruta === prefix || ruta.startsWith(`${prefix}/`))) {
        longest = prefix.length;
        level = candidate;
      }
    }
    return level;
  }

  function tienePermiso(codigo: string): boolean {
    return isSuperAdmin || (access?.capabilities.includes(codigo) ?? false);
  }

  /** true cuando ya se sabe lo que el servidor permite; antes, mejor no esconder nada. */
  const cargado = isSuperAdmin || (isSuccess && Boolean(access));

  return { nivelDeRuta, tienePermiso, cargado };
}

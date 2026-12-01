"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";

import { getMisLineas } from "@/lib/api";
import { useModo, visibleEnModo } from "@/lib/modo";
import { QK } from "@/lib/query-keys";

/** Nombre de una línea y si entra en el modo del panel. Sin línea, o si no se conoce, entra en los dos. */
export function useLineas() {
  const modo = useModo();
  const { data } = useQuery({ queryKey: QK.misLineas(), queryFn: getMisLineas, staleTime: 60_000 });
  const nombre = (id?: number | null) => (id ? data?.find((l) => l.id === id)?.name ?? null : null);
  const enModo = useCallback(
    (id?: number | null) => visibleEnModo(id ? data?.find((l) => l.id === id)?.family : null, modo),
    [data, modo],
  );
  return { modo, nombre, enModo };
}

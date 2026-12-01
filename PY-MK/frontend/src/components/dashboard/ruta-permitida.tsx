"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { getMisMenus } from "@/lib/api";
import { QK } from "@/lib/query-keys";

/** Quien abre por su dirección una pantalla que no le toca ve por qué, no una página vacía. */
export function RutaPermitida({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data } = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, staleTime: 60_000 });
  const sinAcceso = data?.blocked?.some((r) => pathname === r || pathname.startsWith(`${r}/`));
  if (!sinAcceso) return <>{children}</>;
  return (
    <div className="state-panel" role="alert">
      <p>No tienes acceso a este módulo. Si lo necesitas, pídeselo al super admin.</p>
      <Link className="button button-primary" href="/dashboard">Ir al inicio</Link>
    </div>
  );
}

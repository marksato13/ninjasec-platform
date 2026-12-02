"use client";

import { usePathname } from "next/navigation";

import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";

export function AvisoSoloLectura() {
  const pathname = usePathname();
  const { nivelDeRuta } = useMiAcceso();
  const readOnly = nivelDeRuta(pathname) === "read";

  return (
    <div role="status" className={readOnly ? undefined : "sr-only"}>
      {readOnly ? (
        <p className="m-0 rounded-xl border border-[var(--line-active)] bg-[var(--panel-strong)] px-4 py-2 text-sm text-[color:var(--text)]">
          <strong>Solo lectura:</strong> puedes consultar, pero no cambiar nada en este módulo
        </p>
      ) : null}
    </div>
  );
}

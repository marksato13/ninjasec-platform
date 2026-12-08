"use client";

import { useEffect, useState } from "react";
import { getMenuPublico } from "@/lib/api/navigation";
import { capsulaActiva } from "@/lib/capsulas";

const links = [
  { href: "/", label: "Inicio" },
  { href: "/nosotros", label: "Nosotros" },
  { href: "/servicios", label: "Servicios" },
  { href: "/proyectos", label: "Proyectos" },
  { href: "/solucion", label: "Solución" },
  { href: "/contacto", label: "Contacto" },
  { href: "/colabora", label: "Colabora" },
  { href: "/login", label: "Ingresar" },
];

export function usePublicNavigation() {
  const [visiblePaths, setVisiblePaths] = useState<string[] | null>(null);
  useEffect(() => {
    let vivo = true;
    getMenuPublico()
      .then((r) => {
        if (vivo) setVisiblePaths(r.visibles);
      })
      .catch(() => {
        /* se queda con todos los enlaces */
      });
    return () => {
      vivo = false;
    };
  }, []);

  const available = links.filter(({ href }) =>
    (href !== "/solucion" || capsulaActiva("telemetria")) &&
    (href !== "/colabora" || capsulaActiva("colabora")),
  );
  return { available, visiblePaths };
}

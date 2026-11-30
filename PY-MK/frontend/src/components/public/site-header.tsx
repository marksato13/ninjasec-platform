"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { getMenuPublico } from "@/lib/api";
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

export function SiteHeader() {
  const pathname = usePathname();
  // Lo que se muestra lo decide el servidor (menus editables por rol).
  // Mientras no llega, o si falla, se muestra todo: la barra nunca se queda
  // vacia por un fallo de red.
  const [visibles, setVisibles] = useState<string[] | null>(null);
  // En pantallas chicas el menu va plegado detras de un boton.
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    let vivo = true;
    getMenuPublico()
      .then((r) => {
        if (vivo) setVisibles(r.visibles);
      })
      .catch(() => {
        /* se queda con todos los enlaces */
      });
    return () => {
      vivo = false;
    };
  }, []);

  const conApi = capsulaActiva("telemetria");
  // Lo que depende de una capsula apagada devuelve 404: no se enlaza nunca, diga lo que diga
  // el servidor, y tampoco mientras no responde.
  const existe = (href: string) =>
    (href !== "/solucion" || conApi) && (href !== "/colabora" || capsulaActiva("colabora"));
  const enlaces = links.filter((l) => existe(l.href) && (!visibles || visibles.includes(l.href)));

  // El subtitulo promete reporting por API, y los conectores todavía son
  // simulados: solo se dice con la capsula de telemetria encendida.
  const subtitulo = conApi
    ? "API Reporting Platform"
    : "Ciberseguridad y desarrollo para pymes";

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link className="brand-mark" href="/">
          <Image className="brand-mark__logo brand-mark__logo--img" src="/brand/icono-cabeza.webp" alt="" width={44} height={44} priority />
          <span>
            <strong>Ninja Tech</strong>
            <small>{subtitulo}</small>
          </span>
        </Link>

        <button
          type="button"
          className="site-nav-toggle"
          aria-expanded={abierto}
          aria-controls="menu-publico"
          aria-label={abierto ? "Cerrar el menú" : "Abrir el menú"}
          onClick={() => setAbierto((v) => !v)}
        >
          <span aria-hidden>{abierto ? "✕" : "☰"}</span>
        </button>

        <nav id="menu-publico" className={`site-nav ${abierto ? "site-nav--open" : ""}`}>
          {enlaces.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setAbierto(false)}
              className={`site-nav__link ${pathname === link.href ? "site-nav__link--active" : ""}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}

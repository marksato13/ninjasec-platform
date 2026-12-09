"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { usePublicNavigation } from "./use-public-navigation";
import { capsulaActiva } from "@/lib/capsulas";

export function SiteHeader() {
  const pathname = usePathname();
  const { available, visiblePaths } = usePublicNavigation();
  const enlaces = available.filter(({ href }) => !visiblePaths || visiblePaths.includes(href));
  // En pantallas chicas el menu va plegado detras de un boton.
  const [abierto, setAbierto] = useState(false);

  const conApi = capsulaActiva("telemetria");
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

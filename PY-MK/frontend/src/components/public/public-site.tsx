import type { ReactNode } from "react";

import { HomeFooter } from "./home-footer";
import { HomeHeader } from "./home-scenes";
import "@/app/(public)/home.css";
import "./public-site.css";

/**
 * Armazón de las páginas públicas interiores (nosotros, servicios, proyectos,
 * contacto y acceso). Usa la misma cabecera, tokens y pie que la portada,
 * para que el sitio se lea como una sola marca.
 */
export function PublicSite({ children }: { children: ReactNode }) {
  return (
    <div className="home-consulting sitio">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <HomeHeader logoHref="/" />
      <main id="contenido">{children}</main>
      <HomeFooter />
    </div>
  );
}

/**
 * Apertura de una página interior: título, bajada y, si aporta, una escena.
 * Sin rótulos encima del título: la navegación ya dice dónde estás.
 */
export function PageIntro({
  id,
  title,
  children,
  aside,
}: {
  id: string;
  title: string;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className={aside ? "apertura con-escena" : "apertura"} aria-labelledby={id}>
      <div className="envoltura">
        <div className="apertura-texto">
          <h1 id={id}>{title}</h1>
          {children}
        </div>
        {aside}
      </div>
    </section>
  );
}

import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { HomeScene } from "@/components/public/home-scenes";
import { HomepageHighlights } from "@/components/public/homepage-highlights";
import { PageIntro, PublicSite } from "@/components/public/public-site";
import { ServiceRequestForm } from "@/components/public/service-request-form";
import { AREAS, SERVICIOS_PLATAFORMA, areaDeProyecto } from "@/lib/areas-publicas";
import { capsulaActiva } from "@/lib/capsulas";
import { proyectosVisibles } from "@/lib/portafolio";
import { metadatosDePagina } from "@/lib/sitio";

/**
 * Servicios que Ninja Tech ofrece hoy, por área. El contenido y sus límites
 * están en `lib/areas-publicas.ts`. Los destacados los elige el superadmin
 * desde el panel (`HomepageHighlights`) y se muestran tal cual llegan.
 */

export const metadata = {
  ...metadatosDePagina(
    "/servicios",
    "Servicios",
    "Servicios de Ninja Tech en ciberseguridad, infraestructura y desarrollo de software a medida.",
  ),
};

export default function ServiciosPage() {
  const conApi = capsulaActiva("telemetria");
  const projectAreas = new Set(proyectosVisibles().map(areaDeProyecto));
  const areas = conApi
    ? AREAS.map((a) => (a.id === "desarrollo" ? { ...a, servicios: [...a.servicios, ...SERVICIOS_PLATAFORMA] } : a))
    : AREAS;

  return (
    <PublicSite>
      <PageIntro id="servicios-titulo" title="Servicios en tres áreas, con un mismo equipo.">
        <p className="bajada">
          Empezamos entendiendo qué tienes, y solo entonces proponemos qué
          hacer. Cada servicio termina en un entregable que se entiende.
        </p>
        <nav className="indice" aria-label="Áreas de servicio">
          {areas.map((a) => (
            <a key={a.id} href={`#${a.id}`}>
              {a.nombre}
            </a>
          ))}
        </nav>
      </PageIntro>

      {areas.map((area, i) => (
        <section
          key={area.id}
          id={area.id}
          className={i % 2 ? "bloque area-detalle invertida" : "bloque area-detalle"}
          aria-labelledby={`${area.id}-titulo`}
        >
          <div className="envoltura">
            <HomeScene name={area.escena} />
            <div>
              <h2 id={`${area.id}-titulo`}>{area.nombre}</h2>
              <p className="promesa">{area.promesa}</p>
              <ul className="servicios">
                {area.servicios.map((s) => (
                  <li key={s.titulo}>
                    <b>{s.titulo}</b>
                    <span>{s.texto}</span>
                  </li>
                ))}
              </ul>
              {projectAreas.has(area.id) && (
                <Link className="enlace" href={`/proyectos#${area.id}`}>
                  Trabajos de {area.nombre.toLowerCase()}
                  <ArrowRight aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </section>
      ))}

      <div className="envoltura">
        <HomepageHighlights />
      </div>

      <section className="bloque" aria-labelledby="nube-titulo">
        <div className="envoltura">
          <article className="preparacion">
            <p className="estado">En preparación</p>
            <h2 id="nube-titulo">Infraestructura en la nube (AWS)</h2>
            <p>
              Diseño y despliegue en AWS, y conexión de tu oficina con la nube
              por VPN. Todavía no tenemos trabajo propio que enseñar, así que{" "}
              <strong>no se contrata desde aquí</strong>. Aparecerá en{" "}
              {projectAreas.has(null) ? <Link href="/proyectos#en-preparacion">Proyectos</Link> : "Proyectos"} con su
              diagrama y sus mediciones, y no antes.
            </p>
          </article>
        </div>
      </section>

      <section className="cierre" id="solicitar" aria-labelledby="solicitar-titulo">
        <div className="envoltura">
          <div className="panel">
            <div>
              <h2 id="solicitar-titulo">Conversemos sobre tu necesidad.</h2>
              <p>
                Elige el servicio y cuéntanos tu caso. Respondemos con un plan
                de trabajo y la mejor ruta para tu empresa.
              </p>
              <p className="nota">
                ¿No sabes qué servicio elegir? <Link href="/contacto">Agenda una reunión</Link>.
              </p>
            </div>
            <ServiceRequestForm />
          </div>
        </div>
      </section>
    </PublicSite>
  );
}

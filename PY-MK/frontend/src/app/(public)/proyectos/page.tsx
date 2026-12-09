import Image from "next/image";
import Link from "next/link";
import { Activity, ArrowRight, BrickWall, KeyRound, Network, Server, Workflow, type LucideIcon } from "lucide-react";

import { DiagramaProyecto } from "@/components/public/diagrama-proyecto";
import { PageIntro, PublicSite } from "@/components/public/public-site";
import { ConMarca } from "@/components/ui/marca-icono";
import { AREAS, areaDeProyecto } from "@/lib/areas-publicas";
import {
  EVIDENCIA_ETIQUETA,
  proyectosVisibles,
  type IconoDocumento,
  type ProyectoPublico,
} from "@/lib/portafolio";
import { metadatosDePagina } from "@/lib/sitio";

export const metadata = {
  ...metadatosDePagina(
    "/proyectos",
    "Proyectos",
    "Lo que Ninja Tech ha construido en ciberseguridad, infraestructura y desarrollo de software, con su diagrama y el nivel de evidencia de cada trabajo.",
  ),
};

const ICONO_DOC: Record<IconoDocumento, LucideIcon> = {
  firewall: BrickWall,
  switch: Network,
  servidor: Server,
  monitoreo: Activity,
  identidad: KeyRound,
  automatizacion: Workflow,
};

function Tarjeta({ p }: { p: ProyectoPublico }) {
  const ev = EVIDENCIA_ETIQUETA[p.evidencia];
  return (
    <article className="caso" id={p.id} aria-labelledby={`${p.id}-titulo`}>
      <header className="caso-cabeza">
        <div className="caso-etiquetas">
          <span
            className={`badge ${p.evidencia === "preparacion" ? "badge-draft" : "badge-active"}`}
            title={ev.ayuda}
          >
            {ev.texto}
          </span>
          {p.tecnologias.map((t) => (
            <span key={t} className="pill max-w-full whitespace-normal"><ConMarca nombre={t} size={13} /></span>
          ))}
        </div>
        <h3 id={`${p.id}-titulo`}>{p.titulo}</h3>
        <p>{p.resumen}</p>
        <p className="caso-nota">{ev.ayuda}</p>
      </header>

      {p.video ? (
        <video className="proyecto__vista" controls preload="none" poster={p.vista?.src} aria-label={p.video.titulo}>
          <source src={p.video.src} type="video/mp4" />
          <track kind="captions" src={p.video.subtitulos} srcLang="es" label="Español" default />
        </video>
      ) : p.vista ? (
        <Image className="proyecto__vista" src={p.vista.src} alt={p.vista.alt} width={1280} height={720} />
      ) : !p.diagrama ? (
        <p className="proyecto__sinvista">La captura aparecerá aquí cuando el sistema se pueda abrir.</p>
      ) : null}

      <ul className="caso-detalle">
        {p.detalle.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>

      {p.documentos && (
        <section aria-label="Documentación producida">
          <h4>Documentación producida</h4>
          <ul className="proyecto__docs">
            {p.documentos.map((d) => {
              const Icono = ICONO_DOC[d.icono];
              return (
                <li key={d.tema}>
                  <Icono size={20} aria-hidden />
                  <div>
                    <strong>{d.tema}</strong>
                    <span>{d.detalle}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {p.diagrama && (
        <DiagramaProyecto
          titulo={p.diagrama.titulo}
          nodos={p.diagrama.nodos}
          aristas={p.diagrama.aristas}
          alto={p.id === "lab-alta-disponibilidad" ? 480 : 380}
        />
      )}

      {p.limites && (
        <p className="caso-nota">
          <strong>Alcance:</strong> {p.limites}
        </p>
      )}

      {p.enlaces && p.enlaces.length > 0 && (
        <div className="caso-enlaces">
          {p.enlaces.map((e) => (
            <a
              key={e.href}
              className="button button-secondary"
              href={e.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ConMarca nombre={e.texto} url={e.href} />
              {/* La flecha es decorativa: fuera del nombre accesible, que
                  algunos lectores leen como «flecha noreste». El aviso de
                  pestaña nueva va en texto, no en un title. */}
              <span aria-hidden="true">{" ↗"}</span>
              <span className="solo-lectores"> (se abre en una pestaña nueva)</span>
            </a>
          ))}
        </div>
      )}
    </article>
  );
}

export default function ProyectosPage() {
  const visibles = proyectosVisibles();
  const enPreparacion = visibles.filter((p) => areaDeProyecto(p) === null);
  const areas = AREAS.map((a) => ({ ...a, items: visibles.filter((p) => areaDeProyecto(p) === a.id) })).filter(
    (a) => a.items.length > 0,
  );

  return (
    <PublicSite>
      <PageIntro id="proyectos-titulo" title="Lo que hemos construido, y con qué evidencia.">
        <p className="bajada">
          Cada trabajo dice qué es: un producto en línea, un laboratorio propio
          o un trabajo en preparación. No mezclamos las cosas.
        </p>
        <dl className="leyenda">
          {(["producto", "laboratorio", "preparacion"] as const).map((e) => (
            <div key={e}>
              <dt>{EVIDENCIA_ETIQUETA[e].texto}</dt>
              <dd>{EVIDENCIA_ETIQUETA[e].ayuda}</dd>
            </div>
          ))}
        </dl>
        <p className="nota">
          Lo que puedes contratar hoy está en <Link href="/servicios">Servicios</Link>.
        </p>
      </PageIntro>

      {areas.map((area) => (
        <section key={area.id} id={area.id} className="bloque area-casos" aria-labelledby={`${area.id}-casos`}>
          <div className="envoltura">
            <div className="cabeza">
              <h2 id={`${area.id}-casos`}>{area.nombre}</h2>
              <p>{area.promesa}</p>
            </div>
            <div className="casos">
              {area.items.map((p) => (
                <Tarjeta key={p.id} p={p} />
              ))}
            </div>
          </div>
        </section>
      ))}

      {enPreparacion.length > 0 && (
        <section className="bloque" id="en-preparacion" aria-labelledby="preparacion-titulo">
          <div className="envoltura">
            <div className="cabeza">
              <h2 id="preparacion-titulo">En preparación</h2>
              <p>
                Trabajo que todavía no se contrata. Te contamos hacia dónde
                vamos, y aparecerá con su diagrama y sus mediciones cuando
                exista.
              </p>
            </div>
            {enPreparacion.map((p) => (
              <article className="preparacion" key={p.id} id={p.id}>
                <p className="estado">{EVIDENCIA_ETIQUETA[p.evidencia].texto}</p>
                <h3>{p.titulo}</h3>
                <p>{p.resumen}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="cierre" aria-labelledby="proyectos-cierre">
        <div className="envoltura">
          <div className="panel panel-simple">
            <div>
              <h2 id="proyectos-cierre">¿Tienes un caso parecido?</h2>
              <p>Cuéntanos qué necesitas y te decimos cómo lo abordaríamos, y qué sabemos hacer y qué no.</p>
            </div>
            <div className="acciones-cierre">
              <Link className="boton boton-principal" href="/contacto?origen=proyectos">
                Agenda una reunión
              </Link>
              <Link className="enlace" href="/servicios">
                Ver servicios
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicSite>
  );
}

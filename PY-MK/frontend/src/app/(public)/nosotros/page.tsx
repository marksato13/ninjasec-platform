import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { HomeScene } from "@/components/public/home-scenes";
import { PageIntro, PublicSite } from "@/components/public/public-site";
import { AREAS } from "@/lib/areas-publicas";
import { capsulaActiva } from "@/lib/capsulas";
import { metadatosDePagina } from "@/lib/sitio";

export const metadata = {
  ...metadatosDePagina(
    "/nosotros",
    "Nosotros",
    "Quiénes somos en Ninja Tech: un equipo de ciberseguridad, infraestructura y desarrollo que trabaja en casos reales, con dirección técnica.",
  ),
};

export default function NosotrosPage() {
  const conApi = capsulaActiva("telemetria");

  return (
    <PublicSite>
      <PageIntro
        id="nosotros-titulo"
        title="Un solo equipo para tu red, tu seguridad y tu software."
        aside={<HomeScene name="portada" />}
      >
        <p className="bajada">
          Ninja Tech reúne dirección técnica con experiencia en redes y
          seguridad, y un equipo de estudiantes y profesionales que trabaja en
          casos reales, con seguimiento en cada entrega.
        </p>
      </PageIntro>

      <section className="bloque" aria-labelledby="principios-titulo">
        <div className="envoltura dos-columnas">
          <h2 id="principios-titulo">Lo que nos guía</h2>
          <dl className="principios">
            <div>
              <dt>Misión</dt>
              <dd>
                Ayudar a las empresas a ordenar, proteger y hacer crecer su
                tecnología, con servicios claros y entregables que se entienden.
              </dd>
            </div>
            <div>
              <dt>Visión</dt>
              <dd>
                Ser la consultora tecnológica de confianza de las empresas,
                conectando infraestructura, seguridad y desarrollo en un solo
                equipo.
              </dd>
            </div>
            <div>
              <dt>Enfoque</dt>
              <dd>
                Primero entendemos qué tienes, y solo entonces proponemos qué
                hacer. Documentamos lo que construimos y decimos con claridad
                qué sabemos hacer y qué no.
                {conApi &&
                  " Además desarrollamos una plataforma de reporting por API para dispositivos de red y seguridad."}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="bloque metodo" aria-labelledby="equipo-titulo">
        <div className="envoltura">
          <div className="cabeza">
            <h2 id="equipo-titulo">Cómo se arma el equipo</h2>
            <p>
              Cada caso tiene una persona responsable de la dirección técnica y
              un equipo de las áreas que hagan falta. Nadie entrega solo.
            </p>
          </div>
          <ul className="equipo-areas">
            {AREAS.map((area) => (
              <li key={area.id}>
                <h3>{area.nombre}</h3>
                <p>{area.promesa}</p>
                <Link className="enlace enlace-inverso" href={`/servicios#${area.id}`}>
                  Servicios de {area.nombre.toLowerCase()}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="cierre" aria-labelledby="nosotros-cierre">
        <div className="envoltura">
          <div className="panel panel-simple">
            <div>
              <h2 id="nosotros-cierre">¿Trabajamos juntos?</h2>
              <p>
                Cuéntanos qué tienes y qué te preocupa. Te respondemos con lo
                que haríamos, y con lo que no.
              </p>
            </div>
            <div className="acciones-cierre">
              <Link className="boton boton-principal" href="/contacto">
                Agenda una reunión
              </Link>
              <Link className="enlace" href="/proyectos">
                Ver lo que hemos construido
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicSite>
  );
}

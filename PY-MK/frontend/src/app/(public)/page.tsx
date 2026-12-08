import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { HomeHeader, HomeScene } from "@/components/public/home-scenes";
import { EditorialHighlights } from "@/components/public/editorial-highlights";
import { HomepageHighlights } from "@/components/public/homepage-highlights";
import "./home.css";

export const metadata = {
  title: {
    absolute:
      "Ninja Tech · Ciberseguridad, infraestructura y desarrollo de software",
  },
  description:
    "Protegemos tus redes, mantenemos tu infraestructura en pie y construimos el software que tu empresa usa a diario.",
  alternates: { canonical: "/" },
};

import { capsulaActiva } from "@/lib/capsulas";

export default function HomePage() {
  return (
    <div className="home-consulting">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <HomeHeader />
      <main id="contenido">
        <section className="portada" id="inicio" aria-labelledby="titulo">
          <div className="envoltura">
            <div>
              <h1 id="titulo" translate="no">
                Ninja Tech
              </h1>
              <ul className="lineas" aria-label="Áreas de trabajo">
                <li>Ciberseguridad</li>
                <li>Infraestructura</li>
                <li>Desarrollo de software</li>
              </ul>
              <p className="bajada">
                Protegemos tus redes, mantenemos tu infraestructura en pie y
                construimos el software que tu empresa usa a diario.
              </p>
              <div className="cta">
                <Link className="boton boton-principal" href="/contacto">
                  Agenda una reunión
                </Link>
                <Link className="enlace" href="/proyectos">
                  Ver lo que hemos construido
                  <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              <p className="nota">
                ¿Ya trabajas con nosotros?{" "}
                <Link href="/login">Ingresa a tu portal</Link>.
              </p>
            </div>

            <HomeScene name="portada" />
          </div>
        </section>

        <section className="bloque" id="areas" aria-labelledby="areas-titulo">
          <div className="envoltura">
            <div className="cabeza">
              <h2 id="areas-titulo">Tres áreas, un mismo equipo.</h2>
              <p>
                Empezamos entendiendo qué tienes, y solo entonces proponemos qué
                hacer. Cada servicio termina en un entregable que se entiende.
              </p>
            </div>
            <div className="areas">
              <article className="area" aria-labelledby="a1">
                <HomeScene name="ciberseguridad" />
                <h3 id="a1">Ciberseguridad</h3>
                <p>
                  Revisamos dónde estás expuesto y corregimos primero lo que más
                  importa.
                </p>
                <ul className="servicios">
                  <li>
                    <b>Auditoría ISO/IEC 27002</b>
                    <span>
                      Hallazgos clasificados por riesgo y un plan de corrección
                      priorizado.
                    </span>
                  </li>
                  <li>
                    <b>Vulnerabilidades priorizadas</b>
                    <span>
                      No te damos 400 fallos: te decimos cuáles pueden
                      explotarse de verdad.
                    </span>
                  </li>
                </ul>
              </article>
              <article className="area" aria-labelledby="a2">
                <HomeScene name="infraestructura" />
                <h3 id="a2">Infraestructura</h3>
                <p>Redes que resisten una caída y que se pueden mantener.</p>
                <ul className="servicios">
                  <li>
                    <b>Diagnóstico de infraestructura</b>
                    <span>
                      Qué tienes, dónde estás débil y qué corregir primero, sin
                      modificar nada.
                    </span>
                  </li>
                  <li>
                    <b>Firewall y segmentación</b>
                    <span>
                      Firewall perimetral, VLANs por zona y VPN con pfSense,
                      FortiGate y Cisco.
                    </span>
                  </li>
                  <li>
                    <b>Monitoreo y alertas</b>
                    <span>
                      Te avisamos por Telegram o correo antes de que llame un
                      cliente.
                    </span>
                  </li>
                </ul>
              </article>
              <article className="area" aria-labelledby="a3">
                <HomeScene name="desarrollo" />
                <h3 id="a3">Desarrollo de software</h3>
                <p>
                  Construimos el software que tu negocio usa a diario, y
                  probamos que funcione.
                </p>
                <ul className="servicios">
                  <li>
                    <b>Sistemas a medida</b>
                    <span>
                      Aplicaciones web, sistemas internos y MVPs, con despliegue
                      incluido.
                    </span>
                  </li>
                  <li>
                    <b>APIs e integraciones</b>
                    <span>
                      Tus sistemas conectados, para que los datos dejen de
                      copiarse a mano.
                    </span>
                  </li>
                  <li>
                    <b>Automatización y pruebas</b>
                    <span>
                      Flujos que eliminan el trabajo repetitivo, y pruebas de
                      extremo a extremo.
                    </span>
                  </li>
                </ul>
              </article>
            </div>
            <p style={{ marginTop: 12 }}>
              <Link className="enlace" href="/servicios">
                Ver todos los servicios
                <ArrowRight aria-hidden="true" />
              </Link>
            </p>
          </div>
        </section>

        <div className="envoltura">
          <HomepageHighlights />
        </div>

        <section
          className="bloque metodo"
          id="metodo"
          aria-labelledby="metodo-titulo"
        >
          <div className="envoltura">
            <div className="cabeza">
              <h2 id="metodo-titulo">Cómo trabajamos</h2>
              <p>
                Cuatro pasos, en este orden. Te decimos qué podemos hacer, y
                también qué no.
              </p>
            </div>
            <ol className="pasos">
              <li>
                <h3>Revisa</h3>
                <p>
                  Evaluamos tu red, tus sistemas y tus controles de seguridad.
                </p>
              </li>
              <li>
                <h3>Prioriza</h3>
                <p>
                  Ordenamos los hallazgos por riesgo y por impacto en tu
                  negocio.
                </p>
              </li>
              <li>
                <h3>Implementa</h3>
                <p>
                  Aplicamos las correcciones o construimos lo acordado, con un
                  equipo técnico.
                </p>
              </li>
              <li>
                <h3>Informa</h3>
                <p>Te entregamos informes claros, técnicos y ejecutivos.</p>
              </li>
            </ol>
          </div>
        </section>

        <div className="envoltura">
          <EditorialHighlights />
        </div>

        <section
          className="bloque equipo"
          id="equipo"
          aria-labelledby="equipo-titulo"
        >
          <div className="envoltura">
            <div>
              <h2 id="equipo-titulo">
                Consultoría técnica con dirección experta y casos reales.
              </h2>
              <p className="lead">
                Dirección técnica con experiencia en redes y seguridad, y un
                equipo de estudiantes y profesionales de infraestructura,
                desarrollo y ciberseguridad que trabaja en casos reales, con
                seguimiento.
              </p>
              <p style={{ marginTop: 20 }}>
                <Link className="enlace" href="/nosotros">
                  Conoce al equipo
                  <ArrowRight aria-hidden="true" />
                </Link>
              </p>
            </div>
            <dl className="principios">
              <div>
                <dt>Misión</dt>
                <dd>
                  Ayudar a las empresas a ordenar, proteger y hacer crecer su
                  tecnología, con servicios claros y entregables que se
                  entienden.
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
                  Documentamos lo que construimos y decimos con claridad qué
                  sabemos hacer y qué no.
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section
          className="cierre"
          id="contacto"
          aria-labelledby="contacto-titulo"
        >
          <div className="envoltura">
            <div className="panel">
              <div>
                <h2 id="contacto-titulo">Cuéntanos qué necesitas.</h2>
                <p>
                  Si necesitas una revisión de seguridad, soporte de
                  infraestructura o un sistema a medida, definimos contigo el
                  alcance, los tiempos y los entregables.
                </p>
                <ul className="despues">
                  <li>
                    <Check aria-hidden="true" />
                    Leemos tu caso y te escribimos al correo que nos dejes.
                  </li>
                  <li>
                    <Check aria-hidden="true" />
                    Si pediste una reunión, acordamos contigo el día y la hora.
                  </li>
                  <li>
                    <Check aria-hidden="true" />
                    Te decimos qué podemos hacer, y qué no.
                  </li>
                </ul>
              </div>
              <div className="publicos">
                <div className="publico">
                  <b>Para tu empresa</b>
                  <p>
                    Una reunión para entender tu red o tu sistema, sin
                    compromiso.
                  </p>
                  <Link className="boton boton-principal" href="/contacto">
                    Agenda una reunión
                  </Link>
                </div>
                <div className="publico">
                  <b>Ya trabajas con nosotros</b>
                  <p>Sigue tus proyectos y documentos desde tu portal.</p>
                  <Link className="enlace" href="/login">
                    Ingresar al portal
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="pie">
        <div className="envoltura">
          <span>
            <b translate="no">Ninja Tech</b>. Ciberseguridad, infraestructura y
            desarrollo de software. Perú.
          </span>
          <nav aria-label="Rutas del sitio">
            <Link href="/servicios">Servicios</Link>
            <Link href="/proyectos">Proyectos</Link>
            <Link href="/nosotros">Nosotros</Link>
            {capsulaActiva("telemetria") && <Link href="/solucion">Solución</Link>}
            <Link href="/contacto">Contacto</Link>
            <Link href="/login">Ingresar</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

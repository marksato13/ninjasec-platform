import Image from "next/image";
import Link from "next/link";

import { capsulaActiva } from "@/lib/capsulas";
import { REDES } from "@/lib/marketing";

export function SiteFooter() {
  const conApi = capsulaActiva("telemetria");
  const redes = REDES.filter((r) => r.url);

  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div>
          <Image className="site-footer__logo" src="/brand/logo-ninja-tech.webp" alt="Ninja Tech" width={180} height={180} />
          <h2 className="titulo-panel">Ninja Tech</h2>
          <p>
            {conApi
              ? "Plataforma y firma tecnológica orientada a integraciones API, reporting automatizado, dashboards y servicios especializados para infraestructura y ciberseguridad."
              : "Ciberseguridad y desarrollo de software para pequeñas y medianas empresas, en dos áreas: Ninja Sec y Ninja Dev. Un equipo de estudiantes y profesionales que practican con casos reales."}
          </p>
        </div>

        <div>
          <h3 className="text-[1em]">Enlaces</h3>
          <ul>
            <li><Link href="/servicios">Servicios</Link></li>
            <li><Link href="/proyectos">Proyectos</Link></li>
            {/* La solucion describe conectores por API: va con la capsula. */}
            {conApi && <li><Link href="/solucion">Solución</Link></li>}
            <li><Link href="/contacto">Contacto</Link></li>
            {capsulaActiva("colabora") && <li><Link href="/colabora">Colabora</Link></li>}
          </ul>
        </div>

        {redes.length > 0 && (
          <div>
            <h3 className="text-[1em]">Síguenos</h3>
            <ul>
              {redes.map((r) => (
                <li key={r.nombre}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer">{r.nombre}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </footer>
  );
}

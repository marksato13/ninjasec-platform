import Link from "next/link";
import { Check } from "lucide-react";

import { LeadForm } from "@/components/public/lead-form";
import { PublicSite } from "@/components/public/public-site";
import { metadatosDePagina } from "@/lib/sitio";

export const metadata = {
  ...metadatosDePagina(
    "/contacto",
    "Contacto",
    "Agenda una reunión o escríbenos sobre ciberseguridad, infraestructura o desarrollo de software.",
  ),
};

/** Contacto y agenda en una sola página: /agenda-demo redirige aquí (next.config.ts). */
export default function ContactoPage() {
  return (
    <PublicSite>
      <section className="apertura contacto-pagina" aria-labelledby="contacto-titulo">
        <div className="envoltura">
          <div className="apertura-texto">
            <h1 id="contacto-titulo">Cuéntanos qué necesitas.</h1>
            <p className="bajada">
              Elige si prefieres una reunión o dejarnos una consulta. Con lo
              que escribas preparamos la respuesta.
            </p>
            <h2 className="subtitulo">Qué pasa después</h2>
            <ol className="despues">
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
            </ol>
            <p className="nota">
              ¿Ya trabajas con nosotros? <Link href="/login">Ingresa a tu portal</Link>.
            </p>
          </div>
          <LeadForm />
        </div>
      </section>
    </PublicSite>
  );
}

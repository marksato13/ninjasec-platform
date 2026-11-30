import { LeadForm } from "@/components/public/lead-form";
import { PublicPageShell } from "@/components/public/public-page-shell";
import { metadatosDePagina } from "@/lib/sitio";

export const metadata = {
  ...metadatosDePagina(
    "/contacto",
    "Contacto",
    "Agenda una reunión o escríbenos sobre ciberseguridad o desarrollo de software.",
  ),
};

/** Contacto y agenda en una sola página: /agenda-demo redirige aquí (next.config.ts). */
export default function ContactoPage() {
  return (
    <PublicPageShell>
      <div className="contacto">
        <section className="contacto__texto">
          <h1>Cuéntanos qué necesitas</h1>
          <p>Elige si prefieres una reunión o dejarnos una consulta. Con lo que escribas preparamos la respuesta.</p>
          <h2>Qué pasa después</h2>
          <ol>
            <li>Leemos tu caso y te escribimos al correo que nos dejes.</li>
            <li>Si pediste una reunión, acordamos contigo el día y la hora.</li>
            <li>Te decimos qué podemos hacer, y qué no.</li>
          </ol>
        </section>
        <LeadForm />
      </div>
    </PublicPageShell>
  );
}

import { ClaveForm } from "@/components/usuarios/clave-form";
import { PublicPageShell } from "@/components/public/public-page-shell";
import { Mascot } from "@/components/ui/mascot";
import { metadatosDePagina } from "@/lib/sitio";

export const metadata = {
  ...metadatosDePagina("/clave", "Elegir contraseña", "Elige la contraseña de tu cuenta de Ninja Tech."),
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function ClavePage() {
  return (
    <PublicPageShell>
      <div className="acceso">
        <aside className="acceso__kuro">
          <Mascot variant="hero" size="md" priority float={false} glow={false} />
          <p>Tu contraseña la conoces solo tú.</p>
        </aside>
        <div className="acceso__form">
          <h1>Elige tu contraseña</h1>
          <div className="acceso__tarjeta">
            <ClaveForm />
          </div>
        </div>
      </div>
    </PublicPageShell>
  );
}

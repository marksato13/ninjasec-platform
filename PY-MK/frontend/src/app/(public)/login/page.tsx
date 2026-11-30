import { Suspense } from "react";

import { LoginForm } from "@/components/dashboard/login-form";
import { PublicPageShell } from "@/components/public/public-page-shell";
import { Mascot } from "@/components/ui/mascot";
import { metadatosDePagina } from "@/lib/sitio";

export const metadata = {
  ...metadatosDePagina(
    "/login",
    "Ingresar",
    "Acceso al panel de Ninja Tech.",
  ),
  robots: { index: false, follow: false },
};

// Sin cifras ni sellos decorativos: «99.9 % uptime», «SOC» e «ISO 27001» no tenían respaldo.
export default function LoginPage() {
  return (
    <PublicPageShell>
      <div className="acceso">
        <aside className="acceso__kuro">
          <Mascot variant="hero" size="md" priority float={false} glow={false} />
          <p>Desde aquí entran el equipo y los clientes de Ninja Tech.</p>
        </aside>
        <div className="acceso__form">
          <h1>Inicia sesión</h1>
          <p>Te llevamos al panel o al portal según el rol de tu cuenta.</p>
          <div className="acceso__tarjeta">
            <Suspense fallback={<div className="state-panel">Cargando…</div>}>
              <LoginForm />
            </Suspense>
          </div>
        </div>
      </div>
    </PublicPageShell>
  );
}

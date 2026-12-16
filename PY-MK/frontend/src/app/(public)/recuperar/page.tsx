import { metadatosDePagina } from "@/lib/sitio";
import { PublicSite } from "@/components/public/public-site";
import { RecoveryForm } from "@/components/usuarios/recovery-form";
import styles from "@/components/usuarios/recovery.module.css";

export const metadata = {
  ...metadatosDePagina("/recuperar", "Recuperar acceso", "Vuelve a entrar a tu cuenta de Ninja Tech."),
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function RecoveryPage() {
  return (
    <PublicSite>
      <section className={styles.section} aria-labelledby="recovery-heading">
        <div className={styles.panel}>
          <h1 id="recovery-heading">Recupera tu acceso</h1>
          <RecoveryForm />
        </div>
      </section>
    </PublicSite>
  );
}

import { PortalStudyProgress } from "@/components/formacion/study-progress";
import { MiPerfil } from "@/components/perfil/mi-perfil";

/** El cliente edita su perfil y consulta el avance de sus rutas asignadas. */
export default function PortalProfilePage() {
  return (
    <MiPerfil>
      <PortalStudyProgress />
    </MiPerfil>
  );
}

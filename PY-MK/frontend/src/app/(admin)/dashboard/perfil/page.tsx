import { MiPerfil } from "@/components/perfil/mi-perfil";

/**
 * El equipo edita sus datos y su contraseña. Antes solo existía en el portal,
 * que es solo para clientes: nadie del equipo podía cambiar su clave.
 */
export default function PerfilPage() {
  return <MiPerfil dashboard />;
}

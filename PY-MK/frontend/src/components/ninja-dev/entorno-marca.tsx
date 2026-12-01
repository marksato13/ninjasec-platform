import type { Despliegue } from "@/lib/api/deployments";
import { ConMarca } from "@/components/ui/marca-icono";
import { ENTORNO } from "./etiquetas";

type Sistema = { id: number; environments: { id: number; url: string | null; hosting?: string | null }[] };

export function EntornoMarca({ despliegue, sistemas }: { despliegue: Despliegue; sistemas: Sistema[] }) {
  const entorno = sistemas.find((s) => s.id === despliegue.system_id)?.environments
    .find((e) => e.id === despliegue.environment_id);
  const nombre = ENTORNO[despliegue.environment_kind].label;
  return entorno?.url || entorno?.hosting
    ? <ConMarca nombre={nombre} url={entorno.url ?? undefined} marca={entorno.hosting ?? nombre} size={13} />
    : nombre;
}

import { request } from "./client";

/** La oficina virtual: quién está, en qué, con qué equipo y con qué herramienta. */

export type EstadoOficina =
  | "programando"
  | "proyectos"
  | "formacion"
  | "reunion"
  | "jugando"
  | "descansando"
  | "ausente";

export type EquipoOficina = "thinkpad" | "macbook" | "torre" | "ninguno";
export type HerramientaOficina = "claude" | "codex" | "opencode" | "automatiza";

export interface PersonaOficina {
  user_id: number;
  full_name: string;
  initials: string;
  status: EstadoOficina;
  device_kind: EquipoOficina;
  device_label: string | null;
  tools: HerramientaOficina[];
  outfit_color: string;
  hair_color: string;
  seat: number | null;
}

export interface Oficina {
  people: PersonaOficina[];
  /** El catálogo viaja con los datos: añadir un estado no obliga a desplegar
   *  backend y frontend en orden. */
  states: EstadoOficina[];
  devices: EquipoOficina[];
  tool_catalog: HerramientaOficina[];
}

export interface CambioPresencia {
  status?: EstadoOficina;
  device_kind?: EquipoOficina;
  device_label?: string;
  tools?: HerramientaOficina[];
  outfit_color?: string;
  hair_color?: string;
}

export function getOficina(): Promise<Oficina> {
  return request<Oficina>("/office");
}

/** Solo lo propio. No hay forma de editar a otra persona, y es a propósito. */
export function actualizarMiPresencia(cambio: CambioPresencia): Promise<PersonaOficina> {
  return request<PersonaOficina>("/office/me", { method: "PUT", body: JSON.stringify(cambio) });
}

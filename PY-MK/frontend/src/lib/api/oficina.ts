import { request } from "./client";

/** La oficina virtual: quién está, en qué, con qué equipo y con qué herramienta. */

export type EstadoOficina =
  | "programando"
  | "proyectos"
  | "formacion"
  | "reunion"
  | "jugando"
  | "descansando"
  | "conectado"
  | "ausente";

/** Lo que se puede elegir a mano. `auto` significa «dedúcelo de lo que haga».
 *  `conectado` y `ausente` no están: esos los decide el latido. */
export type EstadoElegible = "auto" | Exclude<EstadoOficina, "conectado" | "ausente">;

export type EquipoOficina = "thinkpad" | "macbook" | "torre" | "ninguno";
export type HerramientaOficina = "claude" | "codex" | "opencode" | "automatiza";

export interface PersonaOficina {
  user_id: number;
  full_name: string;
  initials: string;
  status: EstadoOficina;
  /** Lo que esa persona fijó a mano, o `auto`. Solo le sirve a quien edita lo
   *  suyo: el desplegable debe enseñar su elección, no el resultado. */
  chosen_status: EstadoElegible;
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
  /** Los que salen en el desplegable. Menos que `states`: `conectado` y
   *  `ausente` los decide el latido, no la persona. */
  choosable_states: EstadoElegible[];
  devices: EquipoOficina[];
  tool_catalog: HerramientaOficina[];
}

export interface CambioPresencia {
  status?: EstadoElegible;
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

/** «Sigo aquí, y estoy en esta pantalla».
 *
 *  La ruta se traduce a estado en el servidor y se tira: no queda registro de
 *  por dónde pasó nadie. Quien deja de mandarlo sale de la planta solo a los
 *  tres minutos, sin tener que marcar salida. */
export function enviarLatido(path: string): Promise<{ status: EstadoOficina }> {
  return request<{ status: EstadoOficina }>("/office/heartbeat", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

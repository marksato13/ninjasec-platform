import type { EstadoCotizacion, EstadoOrden, EstadoSolicitud, Prioridad, TipoItem } from "@/lib/api";

type Etiqueta = { texto: string; clase: string };

export const SOLICITUD: Record<EstadoSolicitud, Etiqueta> = {
  new: { texto: "Nueva", clase: "badge-pending" },
  reviewing: { texto: "En revisión", clase: "badge-info" },
  quoted: { texto: "Cotizada", clase: "badge-info" },
  converted: { texto: "Con orden", clase: "badge-approved" },
  discarded: { texto: "Descartada", clase: "badge-rejected" },
};

export const COTIZACION: Record<EstadoCotizacion, Etiqueta> = {
  draft: { texto: "Borrador", clase: "badge-draft" },
  sent: { texto: "Esperando respuesta", clase: "badge-pending" },
  approved: { texto: "Aprobada", clase: "badge-approved" },
  rejected: { texto: "Rechazada", clase: "badge-rejected" },
  expired: { texto: "Vencida", clase: "badge-rejected" },
  superseded: { texto: "Reemplazada", clase: "badge-draft" },
};

export const ORDEN: Record<EstadoOrden, Etiqueta> = {
  pending_assignment: { texto: "Pendiente de asignar", clase: "badge-pending" },
  assigned: { texto: "Asignada", clase: "badge-info" },
  in_progress: { texto: "En curso", clase: "badge-info" },
  on_hold: { texto: "En pausa", clase: "badge-pending" },
  completed: { texto: "Terminada, por aceptar", clase: "badge-pending" },
  accepted: { texto: "Aceptada, por cerrar", clase: "badge-approved" },
  closed: { texto: "Cerrada", clase: "badge-draft" },
  cancelled: { texto: "Cancelada", clase: "badge-rejected" },
};

export const PRIORIDAD: Record<Prioridad, string> = { low: "Baja", medium: "Media", high: "Alta", critical: "Crítica" };
export const ITEM: Record<TipoItem, string> = { labor: "Mano de obra", material: "Material", travel: "Traslado" };

export function dinero(monto: string | number, moneda: string): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: moneda }).format(Number(monto));
}

/** Hoy más `dias`, en el día de Lima, como AAAA-MM-DD. */
export function diaDeLima(dias = 0): string {
  return new Date(Date.now() - 5 * 3600_000 + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Campo datetime-local (hora del navegador) ↔ UTC sin zona, como lo guarda el servidor. */
export const aServidor = (local: string) => (local ? new Date(local).toISOString().slice(0, 19) : null);
export function aCampo(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 19)}Z`);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

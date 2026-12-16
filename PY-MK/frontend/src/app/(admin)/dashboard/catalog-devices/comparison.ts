import type { CatalogDeviceItem } from "@/lib/api/catalog-devices";

export const MAX_MODELS = 4;

export function toggleModel(ids: number[], id: number) {
  if (ids.includes(id)) return ids.filter(current => current !== id);
  return ids.length < MAX_MODELS ? [...ids, id] : ids;
}

export const LIFECYCLE_LABEL: Record<string, string> = {
  active: "Activo",
  eos: "Fin de venta",
  eol: "Fin de vida",
};

export const CATEGORY_LABEL: Record<string, string> = {
  router: "Router",
  switch: "Switch",
  firewall: "Firewall",
  access_point: "Access point",
  modem: "Módem",
  server: "Servidor",
  nas: "NAS",
  ups: "UPS",
};

const segments: Record<string, string> = { soho: "SOHO", smb: "Pyme", enterprise: "Empresarial", carrier: "Operador" };
const subcategories: Record<string, string> = { access: "Acceso", distribution: "Distribución", core: "Núcleo", edge: "Borde" };

// Solo especificaciones del listado. El detalle, las instancias y los enlaces no forman parte del comparativo.
const specs: [string, (device: CatalogDeviceItem) => string | number | boolean | null][] = [
  ["Categoría", d => CATEGORY_LABEL[d.category] ?? d.category],
  ["Función", d => d.subcategory && (subcategories[d.subcategory] ?? d.subcategory)],
  ["Segmento", d => d.segment && (segments[d.segment] ?? d.segment)],
  ["Capa OSI", d => d.osi_layer],
  ["Puertos", d => d.port_count],
  ["Velocidad por puerto", d => d.port_speed],
  ["PoE", d => d.poe],
  ["Presupuesto PoE", d => unit(d.poe_budget_w, "W")],
  ["Gestionable", d => d.managed],
  ["Apilable", d => d.stackable],
  ["Montaje en rack", d => d.rack_mountable],
  ["Capacidad de conmutación", d => unit(d.switching_capacity_gbps, "Gbps")],
  ["Rendimiento", d => unit(d.throughput_mbps, "Mbps")],
  ["Consumo", d => unit(d.power_consumption_w, "W")],
  ["Ciclo de vida", d => LIFECYCLE_LABEL[d.lifecycle_status] ?? d.lifecycle_status],
  ["Fin de venta", d => d.eos_date],
  ["Fin de vida", d => d.eol_date],
  ["Precio referencial", d => d.price_range_usd?.trim() ? `USD ${d.price_range_usd.trim()}` : null],
];

function unit(value: number | null, suffix: string) {
  return value == null ? null : `${value} ${suffix}`;
}

export function comparisonRows(models: CatalogDeviceItem[]) {
  return specs.flatMap(([label, read]) => {
    const values = models.map(model => {
      const value = read(model);
      if (typeof value === "boolean") return value ? "Sí" : "No";
      return value == null ? "" : String(value).trim();
    });
    if (!values.some(Boolean)) return [];
    return [{ label, values, different: new Set(values).size > 1 }];
  });
}

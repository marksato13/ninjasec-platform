import { z } from "zod";

import data from "./tecnologias-info.json";

export const TECHNOLOGY_LINES = {
  dev: "Desarrollo",
  sec: "Ciberseguridad",
  infra: "Infraestructura",
  cloud: "Nube",
  automate: "Automatización e IA",
  auditoria: "Auditoría",
} as const;

export type TechnologyLine = keyof typeof TECHNOLOGY_LINES;

export function isTechnologyLine(value: unknown): value is TechnologyLine {
  return typeof value === "string" && Object.hasOwn(TECHNOLOGY_LINES, value);
}

const httpsUrl = z.string().startsWith("https://").url();
const text = z.string().trim().catch("");
const title = z.string().trim().min(1);
const resource = z.object({ titulo: title, url: httpsUrl });

function validEntries<T>(schema: z.ZodType<T>) {
  return z.array(z.unknown()).catch([]).transform((items) =>
    items.flatMap((item) => {
      const result = schema.safeParse(item);
      return result.success ? [result.data] : [];
    }),
  );
}

const technologySheet = z.object({
  slug: title,
  descripcion: text,
  lineas: validEntries(z.custom<TechnologyLine>(isTechnologyLine)).transform((lines) => [...new Set(lines)]),
  oficial: httpsUrl.catch(""),
  documentacion: httpsUrl.catch(""),
  aprender: validEntries(resource.extend({ gratis: z.boolean() })),
  simular: validEntries(resource),
  certificaciones: validEntries(z.object({ nombre: title, emisor: text, url: httpsUrl })),
  ia: validEntries(
    z.object({
      tipo: z.enum(["skill", "mcp", "plugin"]),
      nombre: title,
      fuente: z.union([httpsUrl, z.literal("")]).default(""),
      instalar: text,
    }),
  ),
});

export type FichaTecnologia = z.infer<typeof technologySheet>;

export const FICHAS: Record<string, FichaTecnologia> = Object.fromEntries(
  validEntries(technologySheet).parse(data).map((sheet) => [sheet.slug, sheet]),
);

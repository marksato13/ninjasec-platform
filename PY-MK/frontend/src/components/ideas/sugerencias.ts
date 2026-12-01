/**
 * Puntos de partida por línea: se añaden con un clic y se editan. Son opciones para
 * evaluar, no una decisión; versiones, licencias y precios se comprueban al investigar.
 */

const SEC = ["Wazuh", "OpenVAS", "Trivy", "Nmap", "Suricata"];
const DEV = ["Next.js", "FastAPI", "PostgreSQL", "Docker", "Playwright"];

const POR_CODIGO: Record<string, string[]> = {
  sec: SEC,
  audit: ["ISO/IEC 27001:2022", "ISO/IEC 27002:2022", "CIS Controls v8", "NIST CSF 2.0"],
  infra: ["FortiGate", "pfSense", "MikroTik", "Zabbix", "NetBox", "Proxmox"],
  cloud: ["AWS", "Terraform", "Prowler", "CloudWatch", "WireGuard"],
  dev: DEV,
  auto: ["n8n", "Python", "Google Workspace", "Microsoft Power Automate", "PostgreSQL"],
  soc: ["Wazuh", "Suricata", "TheHive", "Grafana"],
  devops: ["GitHub Actions", "Docker", "Grafana", "Prometheus"],
  data: ["PostgreSQL", "dbt", "Metabase", "Power BI"],
  ai: ["Claude API", "FastAPI", "pgvector"],
  qa: ["Playwright", "pytest", "k6"],
  design: ["Figma", "Storybook"],
};

type LineaBase = { code: string; name: string; family: "sec" | "dev" | null };

export function stackDe(linea?: LineaBase | null): string[] {
  if (!linea) return [];
  return POR_CODIGO[linea.code] ?? (linea.family === "sec" ? SEC : linea.family === "dev" ? DEV : []);
}

export function sumarAlStack(actual: string, pieza: string): string {
  const piezas = actual.split(",").map((x) => x.trim()).filter(Boolean);
  return piezas.some((x) => x.toLowerCase() === pieza.toLowerCase()) ? actual : [...piezas, pieza].join(", ");
}

type DatosPrompt = { title: string; problem?: string | null; stack?: string | null; linea?: LineaBase | null; servicio?: string | null };

/** No lleva clientes ni contactos: se copia a una herramienta externa. */
export function promptPara({ title, problem, stack, linea, servicio }: DatosPrompt): string {
  const seguridad = linea?.family === "sec";
  return [
    "Actúa como consultor técnico para una consultora peruana que atiende a pequeñas y medianas empresas.",
    "",
    `Idea de proyecto: ${title.trim() || "(por completar)"}`,
    `Problema que resuelve: ${problem?.trim() || "(por completar)"}`,
    linea ? `Línea de negocio: ${linea.name}` : null,
    servicio ? `Servicio relacionado: ${servicio}` : null,
    `Tecnologías en evaluación: ${stack?.trim() || "ninguna todavía"}`,
    "",
    "Investiga con fuentes actuales y cita cada una con su enlace y fecha. Entrega:",
    "1. A quién le sirve y cómo lo resuelve hoy.",
    "2. Tres alternativas existentes, con su costo y sus límites.",
    "3. Alcance de una primera versión y qué queda fuera.",
    seguridad
      ? "4. Herramientas recomendadas: licencia, costo, mantenimiento y qué autorización escrita hace falta antes de usarlas."
      : "4. Stack recomendado: por qué, licencia, costo de operación y mantenimiento.",
    seguridad
      ? "5. Normas y controles aplicables, y qué evidencia se entrega."
      : "5. Datos que maneja, seguridad y obligaciones de protección de datos personales en el Perú.",
    "6. Fases, riesgos y qué preguntar al cliente antes de cotizar.",
    "7. Una descripción del proyecto de 255 caracteres como máximo.",
    "",
    "Si no encuentras un dato, escribe «por confirmar»: no lo inventes.",
  ].filter((x): x is string => x !== null).join("\n");
}

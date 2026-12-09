/**
 * Las tres áreas públicas de Ninja Tech: Ciberseguridad, Infraestructura y
 * Desarrollo. Es la única marca que ve el visitante; las líneas internas del
 * panel (`sec`, `dev`) siguen existiendo, pero no se nombran en la web.
 *
 * Los servicios salen del catálogo comercial probado. No aparecen aquí
 * conectarse a los equipos del cliente por API, el informe SOC ni el
 * hardening automatizado: los conectores son simulados. Los precios no se
 * publican, y la nube (AWS) se muestra solo como trabajo en preparación.
 */
import type { SceneName } from "@/components/public/home-scenes";
import type { ProyectoPublico } from "./portafolio";

export type AreaId = "ciberseguridad" | "infraestructura" | "desarrollo";
export type ServicioPublico = { titulo: string; texto: string };

export type AreaPublica = {
  id: AreaId;
  nombre: string;
  escena: SceneName;
  /** Una frase: qué resuelve el área para quien la contrata. */
  promesa: string;
  servicios: ServicioPublico[];
};

export const AREAS: AreaPublica[] = [
  {
    id: "ciberseguridad",
    nombre: "Ciberseguridad",
    escena: "ciberseguridad",
    promesa: "Revisamos dónde estás expuesto y corregimos primero lo que más importa.",
    servicios: [
      {
        titulo: "Auditoría ISO/IEC 27002",
        texto:
          "Evaluamos tu seguridad contra los controles del estándar, con hallazgos clasificados por riesgo y un plan de corrección priorizado. Es de solo lectura.",
      },
      {
        titulo: "Vulnerabilidades priorizadas",
        texto:
          "No te damos 400 fallos: te decimos cuáles pueden explotarse de verdad, para que empieces por ahí.",
      },
    ],
  },
  {
    id: "infraestructura",
    nombre: "Infraestructura",
    escena: "infraestructura",
    promesa: "Redes que resisten una caída y que tu equipo puede mantener.",
    servicios: [
      {
        titulo: "Diagnóstico de infraestructura",
        texto:
          "Revisamos tu red y tus equipos sin modificar nada: qué tienes, dónde estás débil y qué corregir primero. Entregamos informe, diagrama y prioridades.",
      },
      {
        titulo: "Firewall y segmentación de red",
        texto:
          "Firewall perimetral, VLANs por zona, VPN y una vuelta atrás probada. Trabajamos con pfSense, Fortinet (FortiGate) y Cisco, y migramos desde MikroTik.",
      },
      {
        titulo: "Monitoreo y alertas",
        texto:
          "Vigilamos tus servidores y equipos y te avisamos por Telegram o correo antes de que llame un cliente. Con informe mensual.",
      },
      {
        titulo: "Documentación técnica y diagramas",
        texto:
          "Topología actualizada, inventario de activos y procedimientos, para cuando llegue una auditoría o una licitación.",
      },
    ],
  },
  {
    id: "desarrollo",
    nombre: "Desarrollo",
    escena: "desarrollo",
    promesa: "Construimos el software que tu negocio usa a diario, y probamos que funcione.",
    servicios: [
      {
        titulo: "Sistemas a medida",
        texto:
          "Aplicaciones web, sistemas internos y MVPs, con backend, base de datos y despliegue incluidos.",
      },
      {
        titulo: "APIs e integraciones",
        texto: "Conectamos tus sistemas entre sí para que los datos dejen de copiarse a mano.",
      },
      {
        titulo: "Automatización de procesos",
        texto: "Scripts y flujos que eliminan el trabajo repetitivo de tu equipo.",
      },
      {
        titulo: "Pruebas de software",
        texto:
          "Pruebas de extremo a extremo y un control de contrato de la API, las mismas con las que publicamos nuestra propia plataforma.",
      },
    ],
  },
];

/** Solo con la cápsula de telemetría encendida: la plataforma de reporting por API. */
export const SERVICIOS_PLATAFORMA: ServicioPublico[] = [
  { titulo: "Integración API", texto: "Conectamos dispositivos, plataformas y sistemas para centralizar datos." },
  { titulo: "Reporting automatizado", texto: "Generamos reportes técnicos y ejecutivos listos para cliente o gerencia." },
  { titulo: "Dashboards operativos", texto: "Creamos paneles para operación, monitoreo y toma de decisiones." },
];

/**
 * Área pública de un proyecto del portafolio. La nube no es un área activa:
 * devuelve `null` y el proyecto se muestra entre los trabajos en preparación.
 */
export function areaDeProyecto(p: Pick<ProyectoPublico, "linea" | "subarea">): AreaId | null {
  if (p.linea === "dev") return "desarrollo";
  if (p.linea === "sec") return p.subarea === "Infraestructura segura" ? "infraestructura" : "ciberseguridad";
  return null;
}

/**
 * Etiqueta del grupo en el formulario de solicitud según la categoría del
 * catálogo. Solo cambia lo que ve la persona: se sigue enviando el id.
 */
export const AREA_DE_CATEGORIA: Record<string, string> = {
  seguridad: "Ciberseguridad",
  infraestructura: "Infraestructura",
  desarrollo: "Desarrollo",
};

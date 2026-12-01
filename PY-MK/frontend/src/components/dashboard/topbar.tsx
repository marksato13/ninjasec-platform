import { FileBarChart2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getInitials } from "@/lib/role-utils";
import { NotificationCenter } from "./alerts-widget";
import { SelectorModo } from "./selector-modo";

type TopbarProps = {
  user: { name: string; role: string; email: string } | null;
  onMenuClick?: () => void;
};

const topbarTitles: Record<string, { title: string; subtitle: string }> = {
  "/dashboard":                    { title: "Dashboard",             subtitle: "Indicadores y seguimiento operativo" },
  "/dashboard/ninja-dev":          { title: "Guía Ninja Dev",        subtitle: "Cómo trabaja el área de desarrollo" },
  "/dashboard/panel-dev":          { title: "Panel Ninja Dev",       subtitle: "Vencimientos, despliegues, cambios y UAT" },
  "/dashboard/sistemas":           { title: "Sistemas",              subtitle: "Lo que construimos y mantenemos por cliente" },
  "/dashboard/despliegues":        { title: "Despliegues",           subtitle: "Qué versión salió, a dónde y cómo" },
  "/dashboard/clients":            { title: "Clientes",              subtitle: "Empresas, sedes y servicios" },
  "/dashboard/integrations":       { title: "Integraciones",         subtitle: "Conectores, licencias y salud" },
  "/dashboard/devices":            { title: "Dispositivos",          subtitle: "Activos monitoreados por consola" },
  "/dashboard/security-reviews":   { title: "Revisiones",            subtitle: "Checklist, hallazgos y cierres" },
  "/dashboard/support-tickets":    { title: "Tickets",               subtitle: "SLA, asignaciones y resolución" },
  "/dashboard/reports":            { title: "Reportes",              subtitle: "Exportes y consolidados" },
  "/dashboard/leads":              { title: "Posibles clientes",     subtitle: "Captación y seguimiento comercial" },
  "/dashboard/soluciones":         { title: "Soluciones",            subtitle: "Proyectos y posibles clientes por tipo" },
  "/dashboard/ideas":              { title: "Ideas de proyecto",     subtitle: "Qué construir, con qué y cómo investigarlo" },
  "/dashboard/work-windows":       { title: "Ventanas de trabajo",   subtitle: "Cambios autorizados por el cliente" },
  "/dashboard/work-requests":      { title: "Solicitudes",           subtitle: "Pedidos de trabajo y sus cotizaciones" },
  "/dashboard/quotes":             { title: "Cotización",            subtitle: "Ítems, vigencia y decisión" },
  "/dashboard/work-orders":        { title: "Órdenes de trabajo",    subtitle: "Asignación, avance y cierre" },
  "/dashboard/mis-ordenes":        { title: "Mis órdenes",           subtitle: "Lo que tienes que atender" },
  "/dashboard/mis-tareas":         { title: "Mis tareas",            subtitle: "Lo que tienes asignado" },
  "/dashboard/perfil":             { title: "Tu perfil",             subtitle: "Datos y contraseña" },
  "/dashboard/services":           { title: "Servicios",             subtitle: "Catálogo de servicios activos" },
  "/dashboard/projects":           { title: "Proyectos",             subtitle: "Pipeline y estado de proyectos" },
  "/dashboard/users":              { title: "Usuarios",              subtitle: "Cuentas y roles del sistema" },
  "/dashboard/collaborators":      { title: "Colaboradores",         subtitle: "Perfiles y disponibilidad" },
  "/dashboard/applications":       { title: "Postulaciones",         subtitle: "Proceso de selección" },
  "/dashboard/audit":              { title: "Auditoría",             subtitle: "Trazabilidad de acciones" },
  "/dashboard/risks":              { title: "Riesgos",               subtitle: "Activos, amenazas y tratamiento" },
  "/dashboard/vulnerabilities":    { title: "Vulnerabilidades",      subtitle: "CVE priorizadas por EPSS" },
  "/dashboard/sgsi":               { title: "Guía SGSI",             subtitle: "Documentación paso a paso" },
  "/dashboard/netdoctor":          { title: "NetDoctor",             subtitle: "Diagnóstico guiado de red" },
  "/dashboard/catalog-devices":    { title: "Catálogo de equipos",   subtitle: "Modelos, precios y ciclo de vida" },
  "/dashboard/hardening":          { title: "Hardening",             subtitle: "Evaluación de configuración" },
  "/dashboard/soc-report":         { title: "Informe SOC",           subtitle: "Índice de salud por cliente" },
  "/dashboard/formacion":          { title: "Formación",             subtitle: "Rutas hacia una certificación" },
  "/dashboard/settings":           { title: "Configuración",         subtitle: "Ajustes del sistema" },
};

// La ruta mas larga que coincide gana: antes "/dashboard" atrapaba "/dashboard/risks"
// y toda pagina sin entrada propia se titulaba "Dashboard".
function resolveTitle(pathname: string) {
  if (topbarTitles[pathname]) return topbarTitles[pathname];
  const match = Object.entries(topbarTitles)
    .filter(([path]) => path !== "/dashboard" && pathname.startsWith(`${path}/`))
    .sort((a, b) => b[0].length - a[0].length)[0];
  return match?.[1] ?? { title: "Panel", subtitle: "Operación de Ninja Tech" };
}

export function Topbar({ user, onMenuClick }: TopbarProps) {
  const pathname = usePathname();
  const copy = resolveTitle(pathname);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="sidebar-toggle topbar-menu"
          type="button"
          aria-label="Abrir o cerrar el menú"
          onClick={onMenuClick}
        >
          <span />
          <span />
          <span />
        </button>
        <div className="topbar__title">
          <h1>{copy.title}</h1>
          <span className="topbar__subtitle">{copy.subtitle}</span>
        </div>
      </div>

      <div className="topbar-actions">
        {user && (user.role === "super_admin" || user.role === "admin") ? <SelectorModo /> : null}
        <NotificationCenter />
        <ThemeToggle />
        {user && (
          <Link className="user-chip" href="/dashboard/perfil" title="Tu perfil y contraseña">
            <span
              className="profile-avatar"
              style={{ background: `hsl(${(user.name?.charCodeAt(0) ?? 200) % 360}, 50%, 30%)` }}
            >
              {getInitials(user.name || user.email)}
            </span>
            <span className="profile-label">{user.name}</span>
          </Link>
        )}
        {user && (user.role === "super_admin" || user.role === "admin") ? (
          <Link className="button button-secondary topbar-reportes" href="/dashboard/reports" style={{ gap: 6 }}>
            <FileBarChart2 size={14} aria-hidden="true" />
            <span>Reportes</span>
          </Link>
        ) : null}
      </div>
    </header>
  );
}

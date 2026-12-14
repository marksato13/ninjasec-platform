"use client";

import {
  AppWindow,
  CalendarClock,
  ClipboardList,
  FileText,
  FolderKanban,
  HelpCircle,
  LayoutGrid,
  Package,
  Server,
  User,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { getMisMenus } from "@/lib/api";
import { usePortalUser } from "./portal-guard";
import { QK } from "@/lib/query-keys";
import { formatRoleLabel } from "@/lib/role-utils";

type NavItem = { label: string; href: string; icon: React.ReactNode };

const IC = (Icon: React.ElementType) => <Icon size={20} strokeWidth={1.75} aria-hidden="true" />;

export const clientNavItems: NavItem[] = [
  { label: "Inicio",     href: "/portal",           icon: IC(LayoutGrid) },
  { label: "Proyectos",  href: "/portal/projects",  icon: IC(FolderKanban) },
  { label: "Mis sistemas", href: "/portal/sistemas", icon: IC(AppWindow) },
  { label: "Inventario", href: "/portal/inventory", icon: IC(Server) },
  { label: "Documentos", href: "/portal/documents", icon: IC(FileText) },
  { label: "Tickets",    href: "/portal/tickets",   icon: IC(HelpCircle) },
  { label: "Servicios",  href: "/portal/services",  icon: IC(Package) },
  { label: "Trabajos y cotizaciones", href: "/portal/work-orders", icon: IC(ClipboardList) },
  { label: "Ventanas de trabajo", href: "/portal/work-windows", icon: IC(CalendarClock) },
  { label: "Perfil",     href: "/portal/profile",   icon: IC(User) },
];

type PortalSidebarProps = {
  isOpen?: boolean;
  isCollapsed?: boolean;
  onClose?: () => void;
};

export function PortalSidebar({ isOpen = false, isCollapsed = false, onClose }: PortalSidebarProps) {
  const pathname = usePathname();
  const user = usePortalUser();
  const menus = useQuery({
    queryKey: [...QK.navMe(), user.role, user.id],
    queryFn: getMisMenus,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: user.role === "partner" ? 15_000 : false,
  });
  const visible = menus.isSuccess && menus.data.role === user.role ? menus.data.portal : [];
  const navItems = clientNavItems.filter((item) =>
    visible?.includes(item.href) && (user.role !== "partner" || item.href === "/portal/projects")
  );

  return (
    <aside id="main-sidebar" className={`sidebar portal-sidebar ${isOpen ? "sidebar--open" : ""} ${isCollapsed ? "sidebar--collapsed" : ""}`}>

      {/* Brand */}
      <div className="brand-block sidebar-header">
        <div className="logo-space logo-space--marca">
          <Image src="/brand/icono-cabeza.webp" alt="Ninja Tech" width={36} height={36} priority />
        </div>
        {!isCollapsed && (
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: "0.95rem", fontWeight: 700, color: "var(--text)" }}>Ninja Tech</p>
            <span className="pill" style={{ fontSize: "0.75rem", padding: 0, border: 0, background: "none", color: "var(--muted)" }}>
              {formatRoleLabel(user?.role ?? "portal")}
            </span>
          </div>
        )}
        <button
          className="sidebar-close button button-ghost button-icon"
          type="button"
          aria-label="Cerrar menú"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>

      {/* Nav */}
      <nav className="sidebar-nav" aria-label="Navegación principal">
        <div className="sidebar-group">
          <div className="sidebar-group-items">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-item ${pathname === item.href || (item.href !== "/portal" && pathname.startsWith(item.href)) ? "nav-item-active" : ""}`}
                onClick={onClose}
                aria-current={pathname === item.href ? "page" : undefined}
                aria-label={item.label}
                title={isCollapsed ? item.label : undefined}
              >
                <span className="nav-item-icon-wrap">{item.icon}</span>
                {!isCollapsed && <strong>{item.label}</strong>}
              </Link>
            ))}
          </div>
        </div>
      </nav>
    </aside>
  );
}

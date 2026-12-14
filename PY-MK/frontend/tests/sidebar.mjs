import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");
const h = React.createElement;

function load(file, fixtures = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])((name) => fixtures[name] ?? require(name), exports);
  return exports;
}

const modes = load("lib/modo.ts");
const access = load("lib/role-utils.ts");
const staff = [
  "", "/mis-tareas", "/mis-ordenes", "/leads", "/clients", "/soluciones", "/services", "/work-requests",
  "/ideas", "/projects", "/work-orders", "/work-windows", "/support-tickets",
  "/panel-dev", "/sistemas", "/despliegues", "/ninja-dev",
  "/security-reviews", "/risks", "/vulnerabilities", "/devices", "/catalog-devices", "/netdoctor",
  "/sgsi", "/integrations", "/hardening", "/soc-report",
  "/collaborators", "/formacion", "/users", "/applications", "/reports", "/audit", "/settings",
].map((suffix) => "/dashboard" + suffix);

function panel({
  role = "admin", menuRole = role, paths = staff, blocked = [], families = ["sec", "dev"],
  mode = "todo", path = "/dashboard", collapsed = false, error = false, pending = false,
  disabled = [], options = [],
} = {}) {
  const calls = [];
  const menu = { role: menuRole, staff: paths, blocked, families };
  const config = { superficies: { staff: { opciones: options, audiencias: ["admin", "super_admin"] } } };
  const fixtures = {
    "@/lib/auth": { getStoredUser: () => ({ role }) },
    "@/lib/role-utils": access,
    "@/lib/modo": { ...modes, useModo: () => mode },
    "@/lib/capsulas": { rutaDisponible: (href) => !disabled.includes(href) },
    "@/lib/query-keys": { QK: { navMe: () => ["nav"], pendingApprovals: () => ["pending"], navConfig: () => ["config"] } },
    "@/lib/api": {},
    "@/lib/alerts": {},
    "next/image": () => null,
    "next/link": (props) => h("a", props),
    "next/navigation": { usePathname: () => path },
    "@tanstack/react-query": {
      useMutation: () => ({}),
      useQueryClient: () => ({}),
      useQuery: ({ queryKey: [key], enabled }) => {
        if (enabled !== false) calls.push(key);
        return { data: { nav: menu, pending: { pending: 4 }, config }[key], isSuccess: !error && !pending, isError: error };
      },
    },
    "./app-header": { AppHeader: ({ title, home }) => h("header", null, home + " / " + title) },
    "./alerts-widget": {}, "./user-menu": {}, "./selector-modo": {},
  };
  const { Sidebar } = load("components/dashboard/sidebar.tsx", fixtures);
  const html = renderToStaticMarkup(h(Sidebar, { isCollapsed: collapsed }));
  return {
    html, calls,
    hrefs: [...html.matchAll(/href="([^"]*)"/g)].map((item) => item[1]),
    topbar() {
      const { Topbar } = load("components/dashboard/topbar.tsx", fixtures);
      return renderToStaticMarkup(h(Topbar, { user: { role }, expanded: !collapsed }));
    },
    settings() {
      const Page = load("app/(admin)/dashboard/settings/menus/page.tsx", fixtures).default;
      return renderToStaticMarkup(h(Page));
    },
  };
}

test("La gerencia conserva la secuencia completa sin duplicar destinos ni las órdenes del técnico", () => {
  const { html, hrefs, calls } = panel({ role: "super_admin" });
  assert.deepEqual(hrefs, staff.filter((path) => !path.endsWith("/mis-ordenes")));
  const sections = [...html.matchAll(/class="sidebar-group-title">([^<]*)/g)].map((match) => match[1]);
  assert.deepEqual(sections, ["Inicio", "Comercial", "Proyectos y trabajo", "Ninja Dev", "Ninja Sec", "Equipo", "Control"]);
  assert.match(html, /Cartera.*Posibles clientes.*Clientes.*Catálogo.*Soluciones.*Servicios.*Solicitudes y cotizaciones/);
  assert.match(html, /Proyectos y trabajo.*Ideas de proyecto.*Agenda de trabajo.*Tickets/);
  assert.match(html, /4 certificaciones por validar/);
  assert.deepEqual(calls, ["nav", "pending"]);
});

test("Ocultar un hijo mantiene a sus hermanos y elimina los encabezados vacíos", () => {
  const { html, hrefs, calls } = panel({
    paths: ["/dashboard/clients", "/dashboard/leads", "/dashboard/services", "/dashboard/audit"],
    blocked: ["/dashboard/leads", "/dashboard/services"],
  });
  assert.deepEqual(hrefs, ["/dashboard/clients"]);
  assert.match(html, /Cartera/);
  assert.doesNotMatch(html, /Catálogo|Control|certificaciones|Proyectos y trabajo/);
  assert.deepEqual(calls, ["nav"]);
  const catalog = panel({ paths: ["/dashboard/services"] });
  assert.deepEqual(catalog.hrefs, ["/dashboard/services"]);
  assert.match(catalog.html, /Catálogo/);
  assert.doesNotMatch(catalog.html, /Cartera/);
  assert.deepEqual(panel({ role: "super_admin", blocked: ["/dashboard/formacion"] }).calls, ["nav"]);
});

test("El colaborador ve su trabajo. Los otros dos perfiles se quedan en el portal", () => {
  const { html, hrefs, topbar } = panel({ role: "collaborator" });
  assert.match(html, /Mi trabajo.*Mis tareas.*Mis órdenes/);
  assert.match(topbar(), /Mi trabajo/);
  assert.ok(hrefs.includes("/dashboard/clients"));
  assert.doesNotMatch(html, /Usuarios|Control|Posibles clientes|certificaciones|Órdenes de trabajo|Solicitudes y cotizaciones/);
  for (const role of ["client", "partner"]) assert.deepEqual(panel({ role }).hrefs, []);
});

test("Un menú anterior, de otra sesión o con error deja la barra sin destinos", () => {
  assert.deepEqual(panel({ menuRole: "super_admin" }).hrefs, []);
  assert.deepEqual(panel({ pending: true }).hrefs, []);
  const failed = panel({ error: true });
  assert.deepEqual(failed.hrefs, []);
  assert.match(failed.html, /Reintentar menú/);
});

test("Revisiones pertenece a Sec. Modo, familias y cápsulas solo pueden reducir el menú", () => {
  const paths = ["/dashboard/security-reviews", "/dashboard/panel-dev", "/dashboard/integrations", "/dashboard/projects"];
  const disabled = ["/dashboard/integrations"];
  const dev = panel({ mode: "dev", paths });
  assert.deepEqual(dev.hrefs, ["/dashboard/projects", "/dashboard/panel-dev"]);
  assert.deepEqual(panel({ families: ["dev"], paths }).hrefs, dev.hrefs);
  assert.deepEqual(panel({ paths, mode: "sec", disabled }).hrefs, ["/dashboard/projects", "/dashboard/security-reviews"]);
  assert.deepEqual(panel({ paths, families: [] }).hrefs, ["/dashboard/projects"]);
});

test("Desde un detalle se activa solo el destino del perfil, incluso con la barra compacta", () => {
  for (const [role, path, expected, label] of [
    ["admin", "/dashboard/quotes/72", "work-requests", "Solicitudes y cotizaciones"],
    ["admin", "/dashboard/work-orders/63", "work-orders", "Órdenes de trabajo"],
    ["collaborator", "/dashboard/work-orders/63", "mis-ordenes", "Mis órdenes"],
    ["super_admin", "/dashboard/settings/menus", "settings", "Configuración"],
  ]) {
    const { html } = panel({ role, path, collapsed: true });
    const links = [...html.matchAll(/<a [^>]*aria-current="location"[^>]*>/g)];
    assert.equal(links.length, 1);
    assert.ok(links[0][0].includes(`href="/dashboard/${expected}"`));
    assert.ok(links[0][0].includes(`aria-label="${label}"`));
    assert.ok(links[0][0].includes(`title="${label}"`));
    assert.doesNotMatch(html, /sidebar-subtitle/);
  }
  assert.doesNotMatch(panel({ path: "/dashboard/projects-extra" }).html, /aria-current=/);
  assert.match(panel({ path: "/dashboard/settings/menus" }).html, /aria-expanded="true" aria-controls="staff-nav-control"/);
  assert.match(panel({ path: "/dashboard/work-windows" }).topbar(), /Inicio \/ Agenda de trabajo/);
  assert.match(panel({ path: "/dashboard/work-requests" }).topbar(), /Solicitudes y cotizaciones/);
});

test("El editor reúne grupos intercalados sin fusionar los controles por rol", () => {
  const options = [
    ["Comercial", "Servicios", "services"], ["Equipo", "Usuarios", "users"], ["Comercial", "Clientes", "clients"],
  ].map(([grupo, etiqueta, suffix]) => ({
    grupo, etiqueta, clave: "/dashboard/" + suffix, capsula: null, permitidas: ["admin", "super_admin"],
    obligatoria_para: [], visible: { admin: false, super_admin: true },
  }));
  const html = panel({ role: "super_admin", options }).settings();
  assert.equal((html.match(/>Comercial</g) ?? []).length, 1);
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 6);
  assert.match(html, /Servicios para Admin.*Clientes para Admin.*Usuarios para Admin/);
});
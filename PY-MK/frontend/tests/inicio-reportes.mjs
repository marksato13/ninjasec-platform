import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const compiled = new Map();

function load(file, fixtures) {
  if (!compiled.has(file)) {
    const { outputText } = ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    compiled.set(file, compileFunction(outputText, ["exports", "require"]));
  }
  const exports = {};
  compiled.get(file)(exports, name => fixtures[name] ?? require(name));
  return exports;
}

const routes = ["reports", "clients", "devices", "support-tickets", "security-reviews", "leads", "integrations"];
function render({ role = "admin", visible = routes, denied = [], blocked = [],
  families = ["sec", "dev"], telemetry = true, capabilities = [] } = {}) {
  const path = value => "/dashboard/" + value;
  const seen = [];
  const cards = {};
  const values = {
    getMe: { id: 23, role },
    getMisMenus: { role, staff: visible.map(path), blocked: blocked.map(path), families },
    getMiAcceso: { role, capabilities, modules: { integrations: denied.includes("integrations") ? "none" : "read" },
      menus: Object.fromEntries(routes.map(key => [path(key), denied.includes(key) ? "none" : "read"])) },
    getSupportTickets: [{ status: "pending" }, { status: "in_progress" }, { status: "resolved" }],
    getDevices: [{ status: "active" }],
    getDashboardSummary: { reviews: {}, tickets: {}, inventory: { by_status: {} }, findings: { by_severity: {} } },
    getClients: [{ id: 1, company_name: "Cliente reservado" }], getLastExports: {}, getReportRuns: [],
    getLeads: [], getSecurityReviews: [],
  };
  const fixtures = {
    "@/lib/api": new Proxy({}, { get: (_, method) => () => method }),
    "@/lib/query-keys": { QK: new Proxy({}, { get: (_, name) => () => [name] }) },
    "@/lib/capsulas": { capsulaActiva: () => telemetry },
    "@/lib/dashboard-filters": load("lib/dashboard-filters.ts", { "@/lib/modo": {}, "@/lib/lineas": {} }),
    "@/components/ui/button": { Button: ({ children }) => children },
    "@/components/ui/report-card": { ReportCard: props => { cards[props.title] = props; return props.title; } },
    "@tanstack/react-query": {
      useQueryClient: () => ({}),
      useQuery: ({ enabled = true, queryFn }) => {
        const method = queryFn();
        if (enabled) seen.push(method);
        // Simular incluso datos antiguos cuando la consulta fue deshabilitada.
        return { data: values[method], isSuccess: true, status: "success" };
      },
    },
  };
  const Component = load("app/(admin)/dashboard/reports/page.tsx", fixtures).default;
  const html = renderToStaticMarkup(React.createElement(Component));
  return { html, seen, cards };
}

test("Reportes solo de tickets evita consultas globales y cuenta pendientes", () => {
  const { html, seen, cards } = render({ visible: ["reports", "support-tickets"] });
  assert.deepEqual(seen, ["getMe", "getMisMenus", "getMiAcceso", "getSupportTickets"]);
  assert.deepEqual(Object.keys(cards), ["Tickets de soporte"]);
  assert.equal(cards["Tickets de soporte"].meta[1].value, 2);
  assert.doesNotMatch(html, /Cliente reservado/);
});

test("Un administrador Dev con Clientes bloqueado y Leads revocado solo consulta tickets", () => {
  const { seen, cards } = render({ families: ["dev"], blocked: ["clients"], denied: ["leads"] });
  assert.deepEqual(seen, ["getMe", "getMisMenus", "getMiAcceso", "getSupportTickets"]);
  assert.deepEqual(Object.keys(cards), ["Tickets de soporte"]);
});

test("El consolidado exige su capacidad para ofrecer descargas y sus fuentes para cargar", () => {
  const card = "Reporte consolidado";
  const visible = routes.filter(section => section !== "integrations");
  assert.equal(render().cards[card].onPdf, undefined);
  assert.equal(typeof render({ capabilities: ["reports.export"] }).cards[card].onXlsx, "function");
  assert.equal(render({ visible }).cards[card], undefined);
  assert.ok(render({ visible, telemetry: false }).cards[card]);
  assert.equal(render({ visible, telemetry: false, denied: ["integrations"] }).cards[card], undefined);
  assert.ok(render({ role: "super_admin" }).cards[card].onPdf);
});

test("Sin Reportes o fuera de los perfiles de gestión no hay fuentes ni descargas", () => {
  for (const options of [{ denied: ["reports"] }, { role: "partner" }, { role: "client" }, { role: "collaborator" }]) {
    const { seen, cards } = render(options);
    assert.deepEqual(Object.keys(cards), []);
    assert.equal(seen.some(method => !["getMe", "getMisMenus", "getMiAcceso"].includes(method)), false);
  }
});

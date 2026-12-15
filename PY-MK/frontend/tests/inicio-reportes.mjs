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

const { QK } = load("lib/query-keys.ts", { "@/lib/auth": { getStoredUser: () => null } });

const routes = ["reports", "clients", "devices", "support-tickets", "security-reviews", "leads", "integrations"];
function render({ role = "admin", visible = routes, denied = [], blocked = [],
  families = ["sec", "dev"], telemetry = true, capabilities = [], organizationId = 10, userId = 23, clientId = "",
  dates = {}, historyStatus = "success", reviewId = "", download = async () => {} } = {}) {
  const path = value => "/dashboard/" + value;
  const seen = [];
  const cards = {};
  const history = {};
  const invalidations = [];
  // Estado inicial de los filtros de cliente, desde, hasta y revisión.
  const filters = [clientId, "", "", reviewId];
  const values = {
    getMe: { id: userId, role, organization_id: organizationId },
    getMisMenus: { role, staff: visible.map(path), blocked: blocked.map(path), families },
    getMiAcceso: { role, capabilities, modules: { integrations: denied.includes("integrations") ? "none" : "read" },
      menus: Object.fromEntries(routes.map(key => [path(key), denied.includes(key) ? "none" : "read"])) },
    getSupportTickets: [{ status: "pending" }, { status: "in_progress" }, { status: "resolved" }],
    getDevices: [{ status: "active" }],
    getDashboardSummary: { reviews: {}, tickets: {}, inventory: { by_status: {} }, findings: { by_severity: {} } },
    getClients: [{ id: 41, company_name: "Cliente reservado" }], getLastExports: dates,
    getLeads: [], getSecurityReviews: [{ id: 83, client_id: 41 }],
  };
  const fixtures = {
    react: { ...React, useState: initial => React.useState(filters.shift() ?? initial) },
    "@/lib/api": new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "getLastExports") history.clientId = args[0];
      if (method.startsWith("export")) return download(method, ...args);
      return method;
    } }),
    "@/lib/query-keys": { QK },
    "@/lib/capsulas": { capsulaActiva: () => telemetry },
    "@/lib/dashboard-filters": load("lib/dashboard-filters.ts", { "@/lib/modo": {}, "@/lib/lineas": {} }),
    "@/components/ui/button": { Button: ({ children }) => children },
    "@/components/ui/report-card": { ReportCard: props => { cards[props.title] = props; return props.children ?? props.title; } },
    "@tanstack/react-query": {
      useQueryClient: () => ({
        cancelQueries: async () => {},
        invalidateQueries: ({ queryKey }) => invalidations.push(queryKey),
      }),
      useQuery: ({ enabled = true, queryFn, queryKey }) => {
        const method = queryFn();
        if (enabled) seen.push(method);
        if (method === "getLastExports" && enabled) {
          history.key = queryKey;
          return { data: dates, status: historyStatus, isSuccess: historyStatus === "success",
            isError: historyStatus === "error", isPending: historyStatus === "pending" };
        }
        // Simular incluso datos antiguos cuando la consulta fue deshabilitada.
        return { data: values[method], isSuccess: true, status: "success" };
      },
    },
  };
  const Component = load("app/(admin)/dashboard/reports/page.tsx", fixtures).default;
  const html = renderToStaticMarkup(React.createElement(Component));
  return { html, seen, cards, history, invalidations };
}

test("Reportes de tickets consulta su historial y cuenta pendientes sin cargar el resumen global", () => {
  const { html, seen, cards } = render({ visible: ["reports", "support-tickets"] });
  assert.deepEqual(seen, ["getMe", "getMisMenus", "getMiAcceso", "getLastExports", "getSupportTickets"]);
  assert.deepEqual(Object.keys(cards), ["Tickets de soporte"]);
  assert.equal(cards["Tickets de soporte"].meta[1].value, 2);
  assert.doesNotMatch(html, /Cliente reservado/);
});

test("Un administrador Dev con Clientes bloqueado y Leads revocado solo ve tickets y su historial", () => {
  const { seen, cards } = render({ families: ["dev"], blocked: ["clients"], denied: ["leads"] });
  assert.deepEqual(seen, ["getMe", "getMisMenus", "getMiAcceso", "getLastExports", "getSupportTickets"]);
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

const dates = {
  consolidated: "2026-12-01T12:00:00Z", devices: "2026-12-02T12:00:00Z",
  tickets: "2026-12-03T12:00:00Z", reviews: "2026-12-04T12:00:00Z",
  "review-pdf": "2026-12-05T12:00:00Z", pipeline: "2026-12-06T12:00:00Z",
};

test("Cada tarjeta muestra la fecha de su tipo sin depender de IDs ni de la lista de ejecuciones", () => {
  const { cards, seen } = render({ dates });
  assert.ok(!seen.includes("getReportRuns"));
  assert.equal(cards["Reporte consolidado"].lastExportAt, dates.consolidated);
  assert.equal(cards["Inventario de activos"].lastExportAt, dates.devices);
  assert.equal(cards["Tickets de soporte"].lastExportAt, dates.tickets);
  assert.equal(cards["Revisiones de seguridad"].lastExportAt, dates.reviews);
  assert.equal(cards["Informe de seguridad"].lastExportAt, dates["review-pdf"]);
  assert.equal(cards["Pipeline comercial"].lastExportAt, dates.pipeline);
  const partial = render({ visible: ["reports", "support-tickets"], dates });
  assert.equal(partial.cards["Tickets de soporte"].lastExportAt, dates.tickets);
});

test("Solo Revisiones consulta sus dos fechas sin mostrar datos de Clientes", () => {
  const visible = ["reports", "security-reviews"];
  const { cards, seen, html } = render({ visible, dates });
  assert.deepEqual(seen, ["getMe", "getMisMenus", "getMiAcceso", "getLastExports", "getSecurityReviews"]);
  assert.equal(cards["Revisiones de seguridad"].lastExportAt, dates.reviews);
  assert.equal(cards["Informe de seguridad"].lastExportAt, dates["review-pdf"]);
  assert.match(html, /#83/);
  assert.doesNotMatch(html, /Cliente 41|Cliente reservado/);
  assert.match(render({ visible: [...visible, "clients"] }).html, /#83 · Cliente reservado/);
  assert.deepEqual(render({ visible, families: ["dev"] }).seen, ["getMe", "getMisMenus", "getMiAcceso"]);
});

test("Solo Pipeline consulta su historial sin clientes, resumen ni fuentes de seguridad", () => {
  const { cards, seen, history } = render({ visible: ["reports", "leads", "clients"], dates });
  assert.deepEqual(seen, ["getMe", "getMisMenus", "getMiAcceso", "getLastExports", "getLeads"]);
  assert.equal(cards["Pipeline comercial"].lastExportAt, dates.pipeline);
  assert.equal(history.clientId, undefined);
});

test("El historial se aísla por organización, perfil, líneas, permisos y cliente", () => {
  const { history } = render();
  assert.equal(history.clientId, undefined);
  for (const options of [{ organizationId: 99 }, { userId: 97 }, { role: "super_admin" }, { families: ["sec"] },
    { denied: ["leads"] }, { capabilities: ["reports.export"] }]) {
    assert.notDeepEqual(render(options).history.key, history.key);
  }
  const filtered = render({ clientId: "41" }).history;
  assert.equal(filtered.clientId, 41);
  assert.notDeepEqual(filtered.key, history.key);
  assert.notDeepEqual(filtered.key, render({ clientId: "73" }).history.key);
  assert.deepEqual(filtered.key.slice(0, 1), QK.lastExports());
});

test("La consulta al servidor envía client_id solo cuando hay cliente seleccionado", async () => {
  const { getLastExports } = load("lib/api/reports.ts", {
    "./client": {
      request: path => path,
      buildQuery: ({ client_id }) => client_id === undefined ? "" : "?client_id=" + client_id,
    },
  });
  assert.equal(await getLastExports(), "/reports/last-exports");
  assert.equal(await getLastExports(41), "/reports/last-exports?client_id=41");
});

test("La carga y un error de historial no muestran fechas anteriores ni bloquean la exportación", () => {
  for (const historyStatus of ["pending", "error"]) {
    const { cards, html } = render({ historyStatus, dates });
    assert.equal(cards["Pipeline comercial"].lastExportAt, undefined);
    assert.equal(typeof cards["Pipeline comercial"].onXlsx, "function");
    assert.match(html, historyStatus === "pending" ? /Consultando el historial/ : /Reintentar/);
  }
});

test("Solo las generaciones exitosas invalidan fechas, ejecuciones y definiciones de reporte", async () => {
  const options = { role: "super_admin", clientId: "41", reviewId: "83" };
  const requests = new Map();
  const { cards, invalidations } = render({
    ...options, download: async (method, argument) => requests.set(method, argument),
  });
  const actions = Object.values(cards).filter(card => !card.disabled)
    .flatMap(card => [card.onPdf, card.onXlsx]).filter(Boolean);
  assert.equal(actions.length, 7);
  for (const generate of actions) {
    await generate();
    assert.deepEqual(invalidations.splice(0), [QK.lastExports(), QK.reportRuns(), QK.reports()]);
  }
  assert.equal(requests.size, 7);
  assert.equal(requests.get("exportSecurityReviewPdf"), 83);
  assert.equal(requests.get("exportConsolidatedReportPdf").client_id, 41);
  assert.equal(requests.get("exportConsolidatedReportXlsx").client_id, 41);
  assert.ok(!("client_id" in requests.get("exportLeadsXlsx")));

  const failed = render({ ...options, download: async () => { throw new Error("Fallo de prueba"); } });
  await assert.rejects(failed.cards["Reporte consolidado"].onPdf(), /Fallo de prueba/);
  assert.deepEqual(failed.invalidations, []);
});

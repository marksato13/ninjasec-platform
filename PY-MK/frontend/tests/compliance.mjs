import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const folder = "app/(admin)/dashboard/compliance/";

// Ejecuta los componentes reales con respuestas locales y sin iniciar Next.js.
function load(file, fixtures = {}) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(name => fixtures[name] ?? require(name), exports);
  return exports;
}

const controls = load(folder + "controls.ts");
const { emptyFilters, filterControls, controlChanges, controlSchema } = controls;
const control = {
  control_id: 42, code: "A.5.10", title: "Gestión de activos", category: "Organizational",
  applicability: "applicable", implementation_status: "implemented", maturity_level: 4,
  justification: null, responsible_user_id: 19, target_date: "2027-01-01",
};
const excluded = {
  ...control, control_id: 43, code: "A.5.9", applicability: "not_applicable", justification: "Proveedor externo",
};
const summary = {
  client_id: 7, framework: "ISO/IEC 27001:2022", total_controls: 3,
  applicable_controls: 2, implemented_controls: 1, compliance_percentage: 50,
  controls: [control, excluded, {
    ...control, control_id: 44, code: "A.6.2", title: "Contratos", category: "People", implementation_status: "planned",
  }],
};

test("Orden natural del Anexo A, búsqueda por código o título y filtros combinados", () => {
  const codes = filters => filterControls(summary.controls, { ...emptyFilters, ...filters }).map(row => row.code);
  assert.deepEqual(codes({}), ["A.5.9", "A.5.10", "A.6.2"]);
  assert.equal(summary.controls[0].code, "A.5.10");
  assert.deepEqual(codes({ search: " a.5.9 " }), ["A.5.9"]);
  assert.deepEqual(codes({ search: "GESTION", state: "implemented", category: "Organizational" }), ["A.5.10"]);
  assert.deepEqual(codes({ search: "activos", category: "People" }), []);
  assert.deepEqual(codes({ state: "applicable" }), ["A.5.10", "A.6.2"]);
  assert.deepEqual(codes({ state: "not_applicable" }), ["A.5.9"]);
});

test("Solo se admite madurez entera entre 0 y 5, con estado válido y justificación si se excluye", () => {
  const draft = { ...control, justification: "" };
  for (const maturity_level of [-1, 0.5, 6, "3", null]) {
    assert.equal(controlSchema.safeParse({ ...draft, maturity_level }).success, false);
  }
  for (const maturity_level of [0, 5]) {
    assert.equal(controlSchema.safeParse({ ...draft, maturity_level }).success, true);
  }
  assert.equal(controlSchema.safeParse({ ...draft, implementation_status: "unknown" }).success, false);
  for (const justification of [null, "", "  \n "]) {
    assert.equal(controlSchema.safeParse({ ...excluded, justification }).success, false);
  }
});

test("El PUT conserva datos ajenos a la edición, permite volver a aplicar y limpiar el motivo", () => {
  const draft = controlSchema.parse({ ...control, justification: "" });
  assert.deepEqual(controlChanges(control, draft), {});
  assert.deepEqual(controlChanges(control, { ...draft, maturity_level: 0, implementation_status: "partial" }),
    { maturity_level: 0, implementation_status: "partial" });
  assert.deepEqual(controlChanges(control, controlSchema.parse({ ...excluded, maturity_level: 0, justification: "  Tercerizado " })),
    { applicability: "not_applicable", justification: "Tercerizado" });
  assert.deepEqual(controlChanges(excluded, draft), { applicability: "applicable", justification: null });
});

test("Las lecturas y escrituras se dirigen al cliente elegido y rechazan resúmenes cruzados o incompletos", async () => {
  const requests = [];
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => {
      requests.push(args);
      return args[0].endsWith("=8") ? { ...summary, client_id: 8, controls: [] } : summary;
    } },
  });
  assert.equal(await api.getComplianceSoa(7), summary);
  await api.updateControlStatus(7, 42, { maturity_level: 3 });
  assert.deepEqual(requests, [
    ["/compliance/soa?client_id=7"],
    ["/compliance/controls/42?client_id=7", { method: "PUT", body: '{"maturity_level":3}' }],
  ]);
  await assert.rejects(api.getComplianceSoa(8), /declaración completa/);
  await assert.rejects(api.getComplianceSoa(9), /declaración completa/);
});

const buttons = load("components/ui/button.tsx");
const fixtures = {
  "@/components/ui/button": buttons,
  "@/components/ui/empty-state": load("components/ui/empty-state.tsx", {
    "./button": buttons, "./icon-container": load("components/ui/icon-container.tsx"),
  }),
  "@/lib/alerts": {},
  "@/lib/api/compliance": {},
  "@/lib/api/clients": {},
  "@/lib/labels": load("lib/labels.ts"),
  "@/lib/session-expired": {},
  "@/lib/query-keys": { QK: { myAccess: () => ["access"], clients: () => ["clients"] } },
  "./controls": controls,
  "./compliance.module.css": {},
  "@tanstack/react-query": { useMutation: () => ({ isPending: false }), useQueryClient: () => ({}) },
};
const { Declaration } = load(folder + "declaration.tsx", {
  ...fixtures, "./control-editor": load(folder + "control-editor.tsx", fixtures),
  "./configuration-evidence": load(folder + "configuration-evidence.tsx", fixtures),
  "./device-evidence": load(folder + "device-evidence.tsx", fixtures),
  "./finding-evidence": load(folder + "finding-evidence.tsx", fixtures),
  "./incident-evidence": load(folder + "incident-evidence.tsx", fixtures),
  "./portal-access-evidence": load(folder + "portal-access-evidence.tsx", fixtures),
});

function render(props = {}) {
  return renderToStaticMarkup(React.createElement(Declaration, { summary, ...props }));
}

test("El resumen respeta el porcentaje del servidor y distingue cero aplicables de cero implementados", () => {
  const html = render();
  assert.match(html, /50 %/);
  assert.match(html, /Proveedor externo/);
  assert.doesNotMatch(html, /Editar A\.5/);
  const none = render({ summary: {
    ...summary, total_controls: 1, applicable_controls: 0, implemented_controls: 0,
    compliance_percentage: 0, controls: [excluded],
  } });
  assert.match(none, /Sin controles aplicables/);
  assert.doesNotMatch(none, /<progress|0 %/);
});

test("Una edición en línea bloquea filtros y demás filas, exige la justificación al excluir y permite cancelar", () => {
  const html = render({ editing: excluded, canEdit: true });
  assert.match(html, /<fieldset[^>]*disabled/);
  assert.match(html, /<button[^>]*disabled[^>]*aria-label="Editar A\.5\.10"/);
  assert.match(html, /<textarea(?=[^>]*required)(?=[^>]*name="justification")/);
  assert.match(html, /Cancelar/);
  assert.match(html, /Guardar cambios/);
});

test("Sin acceso de equipo no se consulta ni se reutiliza la cartera. Solo administradores con escritura pueden editar", () => {
  for (const [role, level, expected] of [
    ["client", "write", null], ["partner", "read", null], ["admin", "none", null],
    ["collaborator", "write", false], ["admin", "read", false],
    ["admin", "write", true], ["super_admin", "write", true],
  ]) {
    const calls = [];
    const { default: Page } = load(folder + "page.tsx", {
      ...fixtures,
      "./declaration": { Declaration },
      "@/lib/auth": { getStoredUser: () => ({ role }), isAdminRole: r => ["admin", "super_admin"].includes(r) },
      "@/lib/hooks/use-mi-acceso": { useMiAcceso: () => ({
        cargado: true, nivelDeRuta: path => path === "/dashboard/compliance" ? level : undefined,
      }) },
      "@tanstack/react-query": {
        useIsFetching: () => 0,
        useQueryClient: () => ({}),
        useQuery: ({ queryKey }) => {
          calls.push(queryKey);
          return { isSuccess: true, data: [{ id: 7, company_name: "Empresa de prueba" }] };
        },
      },
    });
    const html = renderToStaticMarkup(React.createElement(Page));
    assert.deepEqual(calls, expected === null ? [] : [["clients"]]);
    assert.equal(html.includes("Empresa de prueba"), expected !== null);
    assert.equal(html.includes("Solo lectura"), expected === false);
  }
});

const evidence = {
  client_id: 7, total: 2, with_owner: 1, classified: 1,
  distribution: { public: 0, internal: 1, confidential: 0, restricted: 0 },
  items: [
    { device_id: 1, hostname: "Servidor de prueba", has_owner: true, data_classification: "internal" },
    { device_id: 2, hostname: "Sin datos", has_owner: false, data_classification: null },
  ],
};
const large = {
  ...evidence, total: 125, with_owner: 110, classified: 119,
  distribution: { public: 2, internal: 100, confidential: 10, restricted: 7 },
  items: Array.from({ length: 100 }, (_, i) => ({ ...evidence.items[0], device_id: i + 1, hostname: "Equipo " + (i + 1) })),
};
const { QK } = load("lib/query-keys.ts", { "@/lib/auth": {} });
class ApiError extends Error {
  constructor(status) { super(); this.status = status; }
}

const portal = {
  client_id: 7, linked_profiles: 5, enabled_accounts: 3, disabled_accounts: 2, events: { granted: 8, revoked: 3 },
};
const portalControls = ["A.5.15", "A.5.16"].map((code, i) => ({ ...control, code, control_id: 60 + i }));

function renderPortal(code, result = { data: portal }) {
  const { PortalAccessEvidence } = load(folder + "portal-access-evidence.tsx", {
    ...fixtures, "@/lib/query-keys": { QK }, "@/lib/session-expired": { ApiError },
    "@tanstack/react-query": {
      useQuery: options => {
        assert.deepEqual(options.queryKey, QK.portalAccessEvidence(19, 7));
        assert.equal(options.gcTime, 0);
        assert.equal(options.refetchOnMount, "always");
        return result;
      },
    },
  });
  return renderToStaticMarkup(React.createElement(PortalAccessEvidence, { code, viewerId: 19, clientId: 7 }));
}

test("A.5.15 y A.5.16 requieren administración y lectura de SGSI, Clientes y Usuarios", () => {
  function page(role, denied) {
    let first = true;
    const { default: Page } = load(folder + "page.tsx", {
      ...fixtures, "./declaration": { Declaration },
      "@/lib/query-keys": { QK: { ...QK, myAccess: () => ["access", 19] } },
      react: { ...React, useState: initial => {
        const selectClient = first;
        first = false;
        return React.useState(selectClient ? 7 : initial);
      } },
      "@/lib/auth": { getStoredUser: () => ({ role, id: 19 }), isAdminRole: r => ["admin", "super_admin"].includes(r) },
      "@/lib/hooks/use-mi-acceso": { useMiAcceso: () => ({
        cargado: true, nivelDeRuta: path => path === denied ? "none" : "read",
      }) },
      "@tanstack/react-query": {
        useIsFetching: () => 0, useQueryClient: () => ({}),
        useQuery: ({ queryKey }) => {
          if (queryKey[0] === "clients") return { isSuccess: true, data: [{ id: 7, company_name: "Cliente de prueba" }] };
          assert.deepEqual(queryKey, QK.complianceSoa(7));
          return { isSuccess: true, data: { ...summary, controls: portalControls } };
        },
      },
    });
    return renderToStaticMarkup(React.createElement(Page));
  }
  for (const role of ["admin", "super_admin"]) {
    const html = page(role);
    assert.match(html, /Evidencia de acceso al portal de A\.5\.15/);
    assert.match(html, /Evidencia de acceso al portal de A\.5\.16/);
    assert.doesNotMatch(html, /Editar A\.5|Perfiles vinculados/);
  }
  for (const route of ["/dashboard/compliance", "/dashboard/clients", "/dashboard/users"]) {
    assert.doesNotMatch(page("admin", route), /acceso al portal/);
  }
  assert.doesNotMatch(page("collaborator"), /acceso al portal/);
  const controls = portalControls.map(item => ({ ...item, applicability: "not_applicable" }));
  assert.doesNotMatch(render({ summary: { ...summary, controls }, portalViewerId: 19 }), /acceso al portal/);
  assert.notDeepEqual(QK.portalAccessEvidence(19, 7), QK.portalAccessEvidence(18, 7));
  assert.notDeepEqual(QK.portalAccessEvidence(19, 7), QK.portalAccessEvidence(19, 9));
});

test("El GET del portal descarta datos personales y valida cliente, cuentas y eventos", async () => {
  const calls = [];
  let response = { ...portal, names: ["Dato privado"], events: { ...portal.events, author: "Dato privado" } };
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => { calls.push(args); return response; } },
  });
  assert.deepEqual(await api.getPortalAccessEvidence(7), portal);
  assert.deepEqual(calls, [["/compliance/evidence/portal-access?client_id=7"]]);
  await assert.rejects(api.getPortalAccessEvidence(8));
  for (const invalid of [{ linked_profiles: 4 }, { enabled_accounts: 6, disabled_accounts: -1 },
    { events: { granted: 2.5, revoked: 1 } }, { events: { granted: 2 } }, { events: undefined }]) {
    response = { ...portal, ...invalid };
    await assert.rejects(api.getPortalAccessEvidence(7));
  }
  response = { ...portal, events: null };
  assert.deepEqual(await api.getPortalAccessEvidence(7), response);
});

test("A.5.15 muestra solo la vinculación actual y sus límites sin presentar una matriz ni el historial", () => {
  const html = renderPortal("A.5.15");
  assert.match(html, /Perfiles vinculados<\/dt><dd>5/);
  assert.match(html, /Cuentas habilitadas<\/dt><dd>3/);
  assert.match(html, /Cuentas deshabilitadas<\/dt><dd>2/);
  assert.match(html, /matriz interna de roles y permisos/);
  assert.match(html, /no acredita acceso a funciones/);
  assert.match(html, /no modifica el cumplimiento declarado/);
  assert.doesNotMatch(html, /Concesiones|Retiros|Historial/);
});

test("A.5.16 distingue historial restringido de cero eventos y conserva movimientos sin vínculos vigentes", () => {
  const limited = renderPortal("A.5.16", { data: { ...portal, events: null } });
  assert.match(limited, /Sin acceso completo a Auditoría/);
  assert.match(limited, /Cuentas habilitadas<\/dt><dd>3/);
  assert.doesNotMatch(limited, /Concesiones<\/dt>|Retiros<\/dt>/);
  const zero = renderPortal("A.5.16", { data: { ...portal, events: { granted: 0, revoked: 0 } } });
  assert.match(zero, /Concesiones<\/dt><dd>0/);
  assert.match(zero, /Retiros<\/dt><dd>0/);
  assert.doesNotMatch(zero, /Sin acceso completo/);
  const data = { client_id: 7, linked_profiles: 0, enabled_accounts: 0, disabled_accounts: 0, events: { granted: 2, revoked: 2 } };
  const history = renderPortal("A.5.16", { data });
  assert.match(history, /no hay perfiles vinculados/);
  assert.match(history, /Concesiones<\/dt><dd>2/);
  assert.match(history, /Retiros<\/dt><dd>2/);
  assert.match(history, /registros disponibles/);
  assert.match(history, /altas y bajas globales de cuentas y los cambios de rol/);
});

test("La evidencia del portal oculta la consulta previa al recargar, perder acceso o cambiar de cliente", () => {
  assert.match(renderPortal("A.5.15", { isPending: true }), /Consultando/);
  assert.doesNotMatch(renderPortal("A.5.16", { data: portal, isFetching: true }), /Perfiles vinculados|Retiros/);
  for (const result of [{ isError: true, data: portal }, { data: { ...portal, client_id: 8 } }]) {
    const html = renderPortal("A.5.16", result);
    assert.match(html, /Reintentar/);
    assert.doesNotMatch(html, /Perfiles vinculados|Retiros|no hay perfiles/);
  }
  assert.match(renderPortal("A.5.15", { isError: true, error: new ApiError(403) }), /No tienes permiso/);
});

function renderEvidence(code, result = { data: evidence }) {
  const { DeviceEvidence } = load(folder + "device-evidence.tsx", {
    ...fixtures, "@/lib/query-keys": { QK }, "@/lib/session-expired": { ApiError },
    "@tanstack/react-query": {
      useQuery: options => {
        assert.deepEqual(options.queryKey, QK.inventoryEvidence(19, 7));
        assert.equal(options.gcTime, 0);
        return result;
      },
    },
  });
  return renderToStaticMarkup(React.createElement(DeviceEvidence, { code, viewerId: 19, clientId: 7 }));
}

test("La consulta de inventario verifica el cliente, el límite del detalle y los totales recibidos", async () => {
  const requests = [];
  let response = large;
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => { requests.push(args); return response; } },
  });
  assert.deepEqual(await api.getInventoryEvidence(7), large);
  assert.deepEqual(requests, [["/compliance/evidence/devices?client_id=7"]]);
  await assert.rejects(api.getInventoryEvidence(8));
  for (const invalid of [{ with_owner: 3 }, { classified: 0 }, { total: -1 }, { items: [] },
    { items: [evidence.items[0], evidence.items[0]] }, { distribution: { ...evidence.distribution, public: 3 } }]) {
    response = { ...evidence, ...invalid };
    await assert.rejects(api.getInventoryEvidence(7));
  }
  assert.notDeepEqual(QK.inventoryEvidence(19, 7), QK.inventoryEvidence(18, 7));
  assert.notDeepEqual(QK.inventoryEvidence(19, 7), QK.inventoryEvidence(19, 8));
});

test("Solo se ofrece evidencia en los controles aplicables de inventario y con acceso a Dispositivos", () => {
  const data = { ...summary, controls: [control, excluded, summary.controls[2], { ...control, control_id: 45, code: "A.5.12" }] };
  assert.doesNotMatch(render({ summary: data }), /Ver evidencia de inventario/);
  const html = render({ summary: data, inventoryViewerId: 19 });
  assert.match(html, /Evidencia de inventario de A\.5\.10/);
  assert.match(html, /Evidencia de inventario de A\.5\.12/);
  assert.doesNotMatch(html, /Evidencia de inventario de A\.5\.9|Evidencia de inventario de A\.6\.2|Servidor de prueba/);
  assert.match(html, /50 %/);
});

test("A.5.9 distingue propietario y clasificación sin nombres y A.5.10 solo muestra clasificación por equipo", () => {
  const data = { ...evidence, items: evidence.items.map(item => ({ ...item, device_owner: "Dato privado" })) };
  const inventory = renderEvidence("A.5.9", { data });
  assert.match(inventory, /Sin propietario<\/dt><dd>1/);
  assert.match(inventory, /Asignado/);
  assert.match(inventory, /Sin asignar/);
  assert.doesNotMatch(inventory, /Dato privado/);
  const byDevice = renderEvidence("A.5.10", { data });
  assert.match(byDevice, /Servidor de prueba/);
  assert.match(byDevice, /Interna/);
  assert.match(byDevice, /Sin clasificar/);
  assert.doesNotMatch(byDevice, /[Pp]ropietario|Dato privado|[Vv]erificado/);
});

test("A.5.12 incluye el inventario completo en la distribución aunque el detalle se limite a 100", () => {
  const details = renderEvidence("A.5.9", { data: large });
  assert.match(details, /primeros 100 equipos/);
  assert.match(details, /Sin propietario<\/dt><dd>15/);
  assert.match(details, /Sin clasificar<\/dt><dd>6/);
  const distribution = renderEvidence("A.5.12", { data: large });
  assert.match(distribution, /Confidencial<\/dt><dd>.*?<\/span>10<\/dd>/);
  assert.match(distribution, /Restringida<\/dt><dd>.*?<\/span>7<\/dd>/);
  assert.doesNotMatch(distribution, /Equipo 1|<table/);
});

test("La evidencia diferencia consulta, error, permiso denegado y vacío, y descarta datos desactualizados", () => {
  assert.match(renderEvidence("A.5.9", { isPending: true }), /Consultando/);
  assert.doesNotMatch(renderEvidence("A.5.9", { isFetching: true, data: evidence }), /Servidor de prueba/);
  for (const result of [{ isError: true, data: evidence }, { data: { ...evidence, client_id: 15 } }]) {
    const html = renderEvidence("A.5.9", result);
    assert.match(html, /Reintentar/);
    assert.doesNotMatch(html, /Servidor de prueba|No hay equipos/);
  }
  assert.match(renderEvidence("A.5.9", { isError: true, error: new ApiError(403) }), /No tienes acceso/);
  assert.match(renderEvidence("A.5.12", { data: { ...evidence, total: 0, items: [] } }), /No hay equipos/);
});

const configurations = {
  client_id: 7, total_devices: 12, with_configuration: 9, with_valid_latest: 7,
  comparable: 5, changed: 2, invalid_latest: 2,
};

function renderConfigurations(result = { data: configurations }) {
  const { ConfigurationEvidence } = load(folder + "configuration-evidence.tsx", {
    ...fixtures, "@/lib/query-keys": { QK }, "@/lib/session-expired": { ApiError },
    "@tanstack/react-query": {
      useQuery: options => {
        assert.deepEqual(options.queryKey, QK.configurationEvidence(19, 7));
        assert.equal(options.gcTime, 0);
        assert.equal(options.refetchOnMount, "always");
        return result;
      },
    },
  });
  return renderToStaticMarkup(React.createElement(ConfigurationEvidence, { viewerId: 19, clientId: 7 }));
}

test("A.8.9 requiere acceso a Dispositivos y un control aplicable antes de ofrecer configuraciones", () => {
  const config = { ...control, control_id: 48, code: "A.8.9", category: "Technological" };
  const data = { ...summary, controls: [control, config] };
  const html = render({ summary: data, inventoryViewerId: 19 });
  assert.match(html, /Evidencia de configuraciones de A\.8\.9/);
  assert.match(html, /Evidencia de inventario de A\.5\.10/);
  assert.doesNotMatch(html, /Configuraciones de Cisco IOS/);
  assert.doesNotMatch(render({ summary: data, ticketViewerId: 19 }), /Ver evidencia de configuraciones/);
  const excluded = { ...data, controls: [{ ...config, applicability: "not_applicable" }] };
  assert.doesNotMatch(render({ summary: excluded, inventoryViewerId: 19 }), /Ver evidencia de configuraciones/);
  assert.notDeepEqual(QK.configurationEvidence(19, 7), QK.configurationEvidence(18, 7));
  assert.notDeepEqual(QK.configurationEvidence(19, 7), QK.configurationEvidence(19, 8));
  assert.notDeepEqual(QK.configurationEvidence(19, 7), QK.inventoryEvidence(19, 7));
});

test("La consulta A.8.9 conserva solo los totales, comprueba el cliente y rechaza cifras incoherentes", async () => {
  const calls = [];
  let response = { ...configurations, raw_config: "Texto de prueba", parsed_json: "Detalle de prueba" };
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => { calls.push(args); return response; } },
  });
  assert.deepEqual(await api.getConfigurationEvidence(7), configurations);
  assert.deepEqual(calls, [["/compliance/evidence/configurations?client_id=7"]]);
  await assert.rejects(api.getConfigurationEvidence(8));
  for (const invalid of [{ total_devices: 8 }, { with_valid_latest: 8 }, { comparable: 8 }, { changed: 6 },
    { changed: -1 }, { changed: 1.5 }, { invalid_latest: null }]) {
    response = { ...configurations, ...invalid };
    await assert.rejects(api.getConfigurationEvidence(7));
  }
});

test("A.8.9 cuenta equipos sin configuración, última versión inválida y cambios solo entre comparables", () => {
  const html = renderConfigurations();
  for (const label of ["Equipos activos</dt><dd>12", "Con configuración</dt><dd>9", "Sin configuración</dt><dd>3",
    "Última versión válida</dt><dd>7", "Última versión inválida</dt><dd>2", "Equipos comparables</dt><dd>5",
    "Con cambios</dt><dd>2", "Sin cambios</dt><dd>3", "Cisco IOS", "dos últimas configuraciones guardadas",
    "omite las advertencias", "no modifica el cumplimiento declarado"]) assert.ok(html.includes(label), label);
  const same = renderConfigurations({ data: { ...configurations, changed: 0 } });
  assert.match(same, /Sin cambios<\/dt><dd>5/);
});

test("A.8.9 separa falta de equipos, configuraciones ausentes y versiones que no admiten comparación", () => {
  const empty = {
    client_id: 7, total_devices: 0, with_configuration: 0, with_valid_latest: 0, comparable: 0, changed: 0, invalid_latest: 0,
  };
  assert.match(renderConfigurations({ data: empty }), /No hay equipos activos/);
  assert.match(renderConfigurations({ data: { ...empty, total_devices: 1 } }), /No hay configuraciones guardadas/);
  for (const invalid_latest of [0, 1]) {
    const data = { ...empty, total_devices: 1, with_configuration: 1, with_valid_latest: 1 - invalid_latest, invalid_latest };
    const html = renderConfigurations({ data });
    assert.match(html, /Ningún equipo tiene dos versiones comparables/);
    assert.doesNotMatch(html, /Sin cambios/);
    assert.equal(html.includes("se considera inválida"), invalid_latest === 1);
  }
});

test("A.8.9 oculta la información anterior al actualizar, cambiar de cliente o perder acceso", () => {
  assert.match(renderConfigurations({ isPending: true }), /Consultando las configuraciones/);
  assert.doesNotMatch(renderConfigurations({ data: configurations, isFetching: true }), /Equipos activos/);
  for (const result of [{ isError: true, data: configurations }, { data: { ...configurations, client_id: 9 } }]) {
    const html = renderConfigurations(result);
    assert.match(html, /Reintentar/);
    assert.doesNotMatch(html, /Equipos activos|No hay equipos/);
  }
  assert.match(renderConfigurations({ isError: true, error: new ApiError(403) }), /No tienes acceso/);
});

const ticket = {
  ticket_id: 91, status: "in_progress", opened_at: "2026-12-17T02:00:00Z",
  first_attention_at: "2026-12-17T02:00:25Z", attention_minutes: 0,
};
const incidents = {
  client_id: 7, total: 2, with_attention: 1,
  items: [ticket, { ...ticket, ticket_id: 44, status: "open", first_attention_at: null, attention_minutes: null }],
};

function renderIncidents(result = { data: incidents }) {
  const { IncidentEvidence } = load(folder + "incident-evidence.tsx", {
    ...fixtures, "@/lib/query-keys": { QK }, "@/lib/session-expired": { ApiError },
    "@tanstack/react-query": {
      useQuery: options => {
        assert.deepEqual(options.queryKey, QK.incidentEvidence(19, 7));
        assert.equal(options.gcTime, 0);
        return result;
      },
    },
  });
  return renderToStaticMarkup(React.createElement(IncidentEvidence, { viewerId: 19, clientId: 7 }));
}

test("A.5.24 exige permiso de Tickets independiente de Dispositivos y un control aplicable", () => {
  const incidentControl = { ...control, code: "A.5.24", control_id: 45 };
  const data = { ...summary, controls: [control, incidentControl] };
  const ticketsOnly = render({ summary: data, ticketViewerId: 19 });
  assert.match(ticketsOnly, /Evidencia de tickets de seguridad de A\.5\.24/);
  assert.doesNotMatch(ticketsOnly, /Ver evidencia de inventario|Primera atención registrada/);
  assert.doesNotMatch(render({ summary: data, inventoryViewerId: 19 }), /tickets de seguridad/);
  const skip = { ...data, controls: [{ ...incidentControl, applicability: "not_applicable" }] };
  assert.doesNotMatch(render({ summary: skip, ticketViewerId: 19 }), /tickets de seguridad/);
  assert.notDeepEqual(QK.incidentEvidence(19, 7), QK.incidentEvidence(18, 7));
  assert.notDeepEqual(QK.incidentEvidence(19, 7), QK.incidentEvidence(19, 8));
});

test("La consulta de incidentes valida cliente, fechas, minutos, duplicados y totales antes de mostrar datos", async () => {
  let response = incidents;
  const requests = [];
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => { requests.push(args); return response; } },
  });
  assert.deepEqual(await api.getIncidentEvidence(7), incidents);
  assert.deepEqual(requests, [["/compliance/evidence/incidents?client_id=7"]]);
  await assert.rejects(api.getIncidentEvidence(8));
  for (const invalid of [{ with_attention: 2 }, { total: 3 }, { items: [ticket, ticket], with_attention: 2 }]) {
    response = { ...incidents, ...invalid };
    await assert.rejects(api.getIncidentEvidence(7));
  }
  for (const invalid of [{ opened_at: "ayer" }, { first_attention_at: null }, { attention_minutes: null },
    { attention_minutes: -1 }, { first_attention_at: "2026-12-17T01:59:59Z" }]) {
    response = { ...incidents, items: [{ ...ticket, ...invalid }, incidents.items[1]] };
    await assert.rejects(api.getIncidentEvidence(7));
  }
  response = { ...incidents, items: [{ ...ticket, opened_at: "2026-12-17T02:00:00" }, incidents.items[1]] };
  assert.equal((await api.getIncidentEvidence(7)).items[0].opened_at, ticket.opened_at);
});

test("A.5.24 distingue primera atención registrada de ausencia de registro y muestra hora de Lima", () => {
  const html = renderIncidents();
  assert.match(html, /Primera atención registrada/);
  assert.match(html, /16\/12\/2026.*21:00/);
  assert.match(html, /#91 · En progreso/);
  assert.match(html, /Menos de 1 min/);
  assert.match(html, /#44 · Abierto.*Sin registro/);
  assert.doesNotMatch(html, /respuesta al cliente|cumplimiento verificado/i);
  const data = {
    ...incidents, total: 125, with_attention: 102,
    items: Array.from({ length: 100 }, (_, i) => ({ ...ticket, ticket_id: 125 - i,
      first_attention_at: "2026-12-17T02:18:00Z", attention_minutes: 18 })),
  };
  const limited = renderIncidents({ data });
  assert.match(limited, /100 tickets más recientes de un total de 125/);
  assert.match(limited, /Sin atención registrada<\/dt><dd>23/);
  assert.match(limited, /18 min/);
});

test("Los tickets de otro cliente o en caché nunca reaparecen durante una recarga, error o denegación", () => {
  assert.match(renderIncidents({ isPending: true }), /Consultando tickets/);
  assert.doesNotMatch(renderIncidents({ isFetching: true, data: incidents }), /#91/);
  for (const result of [{ isError: true, data: incidents }, { data: { ...incidents, client_id: 12 } }]) {
    const html = renderIncidents(result);
    assert.match(html, /Reintentar/);
    assert.doesNotMatch(html, /#91|No hay tickets/);
  }
  assert.match(renderIncidents({ isError: true, error: new ApiError(403) }), /No tienes acceso/);
  assert.match(renderIncidents({ data: { client_id: 7, total: 0, with_attention: 0, items: [] } }), /No hay tickets/);
});

const findings = {
  client_id: 7, review_count: 4, total: 10,
  distribution: { critical: 2, high: 0, medium: 4, low: 1, info: 3 },
};
const noOpen = {
  ...findings, total: 0, distribution: { critical: 0, high: 0, medium: 0, low: 0, info: 0 },
};

function renderFindings(result = { data: findings }) {
  const { FindingEvidence } = load(folder + "finding-evidence.tsx", {
    ...fixtures, "@/lib/query-keys": { QK }, "@/lib/session-expired": { ApiError },
    "@tanstack/react-query": {
      useQuery: options => {
        assert.deepEqual(options.queryKey, QK.findingEvidence(19, 7));
        assert.equal(options.gcTime, 0);
        return result;
      },
    },
  });
  return renderToStaticMarkup(React.createElement(FindingEvidence, { viewerId: 19, clientId: 7 }));
}

test("A.8.8 solo ofrece evidencia con acceso a Revisiones y un control aplicable", () => {
  const review = { ...control, code: "A.8.8", control_id: 46, category: "Technological" };
  const data = { ...summary, controls: [control, review] };
  const html = render({ summary: data, reviewViewerId: 19 });
  assert.match(html, /Evidencia de revisiones de A\.8\.8/);
  assert.doesNotMatch(html, /Ver evidencia de inventario|Hallazgos abiertos por severidad/);
  assert.doesNotMatch(render({ summary: data, inventoryViewerId: 19, ticketViewerId: 19 }), /evidencia de revisiones/);
  const skip = { ...data, controls: [{ ...review, applicability: "not_applicable" }] };
  assert.doesNotMatch(render({ summary: skip, reviewViewerId: 19 }), /evidencia de revisiones/);
  assert.notDeepEqual(QK.findingEvidence(19, 7), QK.findingEvidence(18, 7));
  assert.notDeepEqual(QK.findingEvidence(19, 7), QK.findingEvidence(19, 8));
});

test("La consulta de hallazgos acepta solo agregados coherentes y del cliente elegido", async () => {
  const requests = [];
  let response = { ...findings, items: [{ title: "Detalle privado" }] };
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => { requests.push(args); return response; } },
  });
  assert.deepEqual(await api.getFindingEvidence(7), findings);
  assert.deepEqual(requests, [["/compliance/evidence/findings?client_id=7"]]);
  await assert.rejects(api.getFindingEvidence(8));
  for (const invalid of [{ total: 12 }, { review_count: 0 }, { review_count: -1 }, { distribution: {} },
    { distribution: { ...findings.distribution, high: -1, low: 2 } }]) {
    response = { ...findings, ...invalid };
    await assert.rejects(api.getFindingEvidence(7));
  }
  response = { ...noOpen, review_count: 0 };
  assert.deepEqual(await api.getFindingEvidence(7), response);
});

test("A.8.8 ordena las cinco severidades, incluye ceros y distingue una revisión sin abiertos de la falta de revisiones", () => {
  const html = renderFindings();
  assert.match(html, /Revisiones<\/dt><dd>4/);
  assert.match(html, /Hallazgos abiertos<\/dt><dd>10/);
  assert.deepEqual([...html.matchAll(/<dt>([^<]+)<\/dt><dd><span[^>]*><\/span>(\d+)<\/dd>/g)]
    .map(([, label, count]) => [label, count]),
  [["Crítica", "2"], ["Alta", "0"], ["Media", "4"], ["Baja", "1"], ["Info", "3"]]);
  assert.match(html, /estado «Abierto»/);
  assert.match(html, /no modifica el cumplimiento declarado/);
  const none = renderFindings({ data: { ...noOpen, review_count: 0 } });
  assert.match(none, /No hay revisiones de seguridad/);
  assert.doesNotMatch(none, /no tienen hallazgos abiertos|data-severity/);
  const reviewed = renderFindings({ data: noOpen });
  assert.match(reviewed, /no tienen hallazgos abiertos/);
  assert.doesNotMatch(reviewed, /No hay revisiones|data-severity|NaN/);
});

test("A.8.8 oculta cifras previas ante recarga, error, denegación o cruce de cliente", () => {
  assert.match(renderFindings({ isPending: true }), /Consultando las revisiones/);
  assert.doesNotMatch(renderFindings({ data: findings, isFetching: true }), /data-severity/);
  for (const result of [{ isError: true, data: findings }, { data: { ...findings, client_id: 12 } }]) {
    const html = renderFindings(result);
    assert.match(html, /Reintentar/);
    assert.doesNotMatch(html, /data-severity|No hay revisiones/);
  }
  assert.match(renderFindings({ isError: true, error: new ApiError(403) }), /No tienes acceso/);
});

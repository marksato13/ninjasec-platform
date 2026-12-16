import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");
const base = "app/(admin)/dashboard/architecture/";

function load(file, fixtures = {}) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(name => fixtures[name] ?? require(name), exports);
  return exports;
}

const button = load("components/ui/button.tsx");
const emptyState = load("components/ui/empty-state.tsx", {
  "./button": button, "./icon-container": load("components/ui/icon-container.tsx"),
});
const modelBrowser = load(base + "model-browser.tsx", {
  "@/components/ui/empty-state": emptyState, "./architecture.module.css": { default: {} },
});
const path = "/dashboard/architecture";
const directory = "/dashboard/clients";
const clients = [{ id: 4, company_name: "Planta Sur" }, { id: 9, company_name: "Planta Norte" }];
const item = { id: 8, model_id: 1, name: "Almacén", element_type: "Node", layer: "technology",
  description: "Inventario de prueba", source_module: "devices", source_id: "17" };
const model = { id: 1, client_id: 4, name: "Distribución", state: "baseline", version: "2.0",
  status: "approved", adm_phase: "D", elements: [item] };
const second = { ...model, id: 2, client_id: 9, name: "Atención", state: "target",
  elements: [{ ...item, id: 11, model_id: 2, layer: "application", name: "Pedidos" }] };

class ApiError extends Error {
  constructor(status) { super(); this.status = status; }
}
function render({
  role = "collaborator", staff = [path, directory], blocked = [], level = "read", ready = true, checking = 0,
  models = { isSuccess: true, data: [model, second] }, names = { isSuccess: true, data: clients },
} = {}) {
  const calls = [];
  const Page = load(base + "page.tsx", {
    "./model-browser": modelBrowser,
    "@/components/ui/button": button,
    "@/components/ui/empty-state": emptyState,
    "@/lib/api": {},
    "@/lib/session-expired": { ApiError },
    "@/lib/hooks/use-mi-acceso": { useMiAcceso: () => ({ cargado: ready, nivelDeRuta: () => level }) },
    "@/lib/query-keys": { QK: new Proxy({}, { get: (_, name) => () => [name] }) },
    "@tanstack/react-query": {
      useIsFetching: () => checking,
      useQuery: ({ queryKey: [key], enabled = true }) => {
        if (enabled) calls.push(key);
        if (key === "navMe") return { data: { role, staff, blocked } };
        return { isSuccess: false, ...(key === "architectureModels" ? models : names) };
      },
    },
  }).default;
  return { html: renderToStaticMarkup(React.createElement(Page)), calls };
}

test("Arquitectura no consulta modelos ni clientes con permisos pendientes, denegados o sin verificar", () => {
  for (const access of [
    { ready: false }, { ready: false, checking: 1 }, { role: "client" }, { role: "partner" },
    { level: "none" }, { staff: [directory] }, { blocked: [path] }, { blocked: ["/dashboard"] },
  ]) {
    const { html, calls } = render(access);
    assert.deepEqual(calls, ["navMe"]);
    assert.doesNotMatch(html, /Distribución|Planta Sur/);
  }
});

test("El listado ofrece los modelos permitidos y muestra la primera capa con elementos del modelo activo", () => {
  for (const role of ["super_admin", "admin", "collaborator"]) {
    const { html, calls } = render({ role });
    assert.deepEqual(calls, ["navMe", "architectureModels", "clients"]);
    for (const label of ["Planta Sur", "Planta Norte", "Distribución", "Atención", "Versión 2.0", "Actual",
      "Objetivo", "Fase ADM D", "Aprobado", "Almacén", "Node", "devices #17", "Inventario de prueba"]) {
      assert.ok(html.includes(label), label);
    }
    assert.match(html, /<table/);
    assert.doesNotMatch(html, /Pedidos|Crear|Editar|Eliminar/);
  }
});

test("Cada una de las cinco capas aísla sus filas y descarta elementos ajenos al modelo", () => {
  const labels = { motivation: "Motivación", business: "Negocio", application: "Aplicación",
    technology: "Tecnología", implementation: "Implementación" };
  for (const [layer, label] of Object.entries(labels)) {
    const elements = [{ ...item, layer }, { ...item, layer, id: 19, model_id: 2, name: "Ajeno" }];
    const { html } = render({ models: { isSuccess: true, data: [{ ...model, elements }] } });
    for (const name of Object.values(labels)) assert.ok(html.includes(name));
    assert.ok(html.includes(`capa de ${label}`));
    assert.match(html, /Almacén/);
    assert.doesNotMatch(html, /Ajeno/);
  }
});

test("Una consulta fallida no muestra información anterior ni se confunde con un resultado vacío", () => {
  const pending = render({ models: { isPending: true } });
  assert.match(pending.html, /Cargando modelos/);
  const failed = render({ models: { isError: true, data: [model] } });
  assert.match(failed.html, /No se pudieron cargar los modelos/);
  assert.match(failed.html, /Reintentar/);
  const forbidden = render({ models: { isError: true, error: new ApiError(403), data: [model] } });
  assert.match(forbidden.html, /No tienes permiso/);
  const empty = render({ models: { isSuccess: true, data: [] } });
  assert.match(empty.html, /No hay modelos disponibles/);
  for (const { calls, html } of [pending, failed, forbidden, empty]) {
    assert.deepEqual(calls, ["navMe", "architectureModels"]);
    assert.doesNotMatch(html, /Distribución|Planta Sur/);
  }
  const noElements = render({ models: { isSuccess: true, data: [{ ...model, elements: [] }] } });
  assert.match(noElements.html, /Este modelo aún no tiene elementos/);
});

test("Sin permiso de Clientes o al fallar esa consulta usa identificadores, incluso si hay nombres en caché", () => {
  const denied = render({ blocked: [directory] });
  assert.deepEqual(denied.calls, ["navMe", "architectureModels"]);
  const failed = render({ names: { isError: true, data: clients } });
  assert.match(failed.html, /No se pudieron cargar los nombres/);
  for (const { html } of [denied, failed]) {
    assert.doesNotMatch(html, /Planta Sur|Planta Norte/);
    assert.match(html, /Cliente #4/);
    assert.match(html, /Almacén/);
  }
});

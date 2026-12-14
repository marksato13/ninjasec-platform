import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

function load(file, fixtures = {}) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])((name) => fixtures[name] ?? require(name), exports);
  return exports;
}

function api(request) {
  return load("lib/api/quote-policy.ts", { "./client": { request } });
}

const limits = { PEN: "750.25", USD: null };

test("Los dos topes son obligatorios, independientes y admiten decimales positivos sin redondeo", () => {
  const { reviewPolicy } = api();
  assert.deepEqual(reviewPolicy.parse({ PEN: "750,25", USD: null }), limits);
  assert.deepEqual(reviewPolicy.parse({ PEN: null, USD: "0,01" }), { PEN: null, USD: "0.01" });
  assert.equal(reviewPolicy.parse({ PEN: null, USD: "9999999999.99" }).USD, "9999999999.99");
  assert.equal(reviewPolicy.parse({ PEN: "0007.5", USD: null }).PEN, "7.50");
  for (const value of [undefined, 5, "", "-1", "0", "0,00", "0.001", "1e9", "10 000", "10000000000"]) {
    assert.equal(reviewPolicy.safeParse({ PEN: value, USD: null }).success, false);
  }
  assert.equal(reviewPolicy.safeParse({ PEN: null }).success, false);
});

test("La consulta no usa caché HTTP y el guardado envía ambas monedas o se bloquea", async () => {
  const calls = [];
  const { getReviewPolicy, updateReviewPolicy } = api(async (path, options) => {
    calls.push({ path, options });
    return limits;
  });
  const { signal } = new AbortController();
  assert.deepEqual(await getReviewPolicy(signal), limits);
  assert.deepEqual(calls[0], { path: "/quotes/review-policy", options: { signal, cache: "no-store" } });
  await updateReviewPolicy({ ...limits, PEN: "750,25" });
  assert.deepEqual(calls[1], { path: "/quotes/review-policy", options: { method: "PUT", body: JSON.stringify(limits) } });
  await assert.rejects(updateReviewPolicy({ USD: null }));
  assert.equal(calls.length, 2);
  await assert.rejects(api(async () => ({ USD: null })).getReviewPolicy(signal));
});

function render(policy, mutation = {}) {
  const effects = [];
  let handlers;
  const fixture = {
    "@/lib/api/quote-policy": api(),
    "@/lib/alerts": { notifySuccess: () => effects.push("guardado") },
    "@/lib/query-keys": { QK: { quotes: () => ["quotes"] } },
    "@/components/ui/button": load("components/ui/button.tsx"),
    "@/components/ui/modal": load("components/ui/modal.tsx"),
    "@tanstack/react-query": {
      useQueryClient: () => ({ invalidateQueries: ({ queryKey }) => effects.push(queryKey) }),
      useQuery: () => policy,
      useMutation: options => { handlers = options; return mutation; },
    },
    "./queue.module.css": {},
  };
  const { PolicyDialog } = load("app/(admin)/dashboard/work-requests/review-policy.tsx", fixture);
  const html = renderToStaticMarkup(React.createElement(PolicyDialog, { viewerId: 12, close: () => effects.push("cerrado") }));
  return { html, effects, handlers };
}

test("Cargar o fallar nunca abre el formulario con topes obsoletos", () => {
  const pending = render({ isPending: true }).html;
  const stale = render({ isFetching: true, data: limits }).html;
  const failed = render({ isError: true, data: limits }).html;
  for (const html of [pending, stale, failed]) assert.doesNotMatch(html, /Guardar topes|750.25|<input/);
  assert.match(pending, /Consultando/);
  assert.match(failed, /Reintentar/);
});

test("No se inventan topes, el error de guardado permite corregirlos y al guardar se actualizan lista y detalle", async () => {
  const none = render({ isSuccess: true, data: { PEN: null, USD: null } }).html;
  assert.equal(none.match(/Sin tope/g).length, 2);
  assert.doesNotMatch(none, /inputMode="decimal"/i);
  const { html, handlers, effects } = render({ isSuccess: true, data: limits }, { isError: true });
  assert.match(html, /No se pudieron guardar/);
  assert.match(html, /750.25/);
  assert.match(html, /Sin tope/);
  assert.match(html, /disabled=""[^>]*>Guardar topes/);
  assert.deepEqual(effects, []);
  await handlers.onSuccess();
  assert.deepEqual(effects, ["cerrado", ["quotes"], "guardado"]);
});

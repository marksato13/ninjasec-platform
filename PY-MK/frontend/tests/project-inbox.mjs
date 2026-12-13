import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { MutationCache, QueryClient, QueryClientProvider } = require("@tanstack/react-query");
const runtime = require("react/jsx-runtime");

function load(file, fixtures) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["exports", "require"])(exports, (name) => fixtures[name] ?? require(name));
  return exports;
}

const { QK } = load("../src/lib/query-keys.ts", { "@/lib/auth": { getStoredUser: () => ({ id: 22 }) } });
const lists = [QK.myTasks(), QK.portalProjectTasks(9)];
const other = [QK.portalProjectTasks(8), QK.tracking(8), QK.projectInbox(8, true), QK.myGitHubTasks(22)];

function inbox(createProjectMessageTask) {
  let click, settled;
  const cache = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
    mutationCache: new MutationCache({ onSettled: (_, error) => settled(error) }),
  });
  for (const key of [...lists, ...other, QK.tracking(9)]) cache.setQueryData(key, []);
  const message = { id: 44, body: "Entrega", task_id: null, created_at: "2026-12-12T15:03:00Z" };
  cache.setQueryData(QK.projectInbox(9, true), { pages: [[message]], pageParams: [null] });

  // Ejecutar el botón del buzón con la mutación y la caché reales, sin un navegador.
  const { ProjectInbox } = load("../src/components/tracking/project-inbox.tsx", {
    "@/lib/query-keys": { QK },
    "@/lib/api/tracking": { createProjectMessageTask },
    "./project-inbox.module.css": {},
    "react/jsx-runtime": {
      ...runtime,
      jsx(type, props, key) {
        if (type === "button" && props.children === "Crear tarea para mí") click = props.onClick;
        return runtime.jsx(type, props, key);
      },
    },
  });
  renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache },
    React.createElement(ProjectInbox, { projectId: 9, team: true })));
  return { cache, convert: () => new Promise((resolve) => { settled = resolve; click(); }) };
}

test("tras convertir y reintentar, Mis tareas y el proyecto muestran la tarea una sola vez sin esperar un minuto", async () => {
  const { cache, convert } = inbox(async (project, message) => {
    assert.deepEqual([project, message], [9, 44]);
    return { task_id: 123 };
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await convert(), null);
    for (const queryKey of lists) {
      const tasks = await cache.fetchQuery({ queryKey, queryFn: async () => [{ id: 123 }] });
      assert.deepEqual(tasks, [{ id: 123 }], JSON.stringify(queryKey));
    }
    for (const key of [QK.tracking(9), QK.projectInbox(9, true)]) {
      assert.equal(cache.getQueryState(key).isInvalidated, true);
    }
    for (const key of other) assert.equal(cache.getQueryState(key).isInvalidated, false);
  }
});

test("una conversión fallida conserva las consultas previas", async () => {
  const failure = new Error("Fallo simulado");
  const { cache, convert } = inbox(async () => { throw failure; });
  assert.equal(await convert(), failure);
  for (const query of cache.getQueryCache().getAll()) assert.equal(query.state.isInvalidated, false);
});

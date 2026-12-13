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
  const message = { body: "Entrega", task_id: null, created_at: "2026-12-12T15:03:00Z" };
  const recent = Array.from({ length: 50 }, (_, index) => ({ ...message, id: 46 + index }));
  const older = [{ ...message, id: 43, task_id: 71 }, { ...message, id: 44 }, { ...message, id: 45 }];
  const thread = { pages: [recent, older], pageParams: [null, 46] };
  for (const key of [QK.projectInbox(9, true), QK.projectInbox(9, false), QK.projectInbox(8, true)]) {
    const data = structuredClone(thread);
    if (key[2] === false) data.pages[1][0].task_id = null;
    cache.setQueryData(key, data);
  }

  // Ejecutar el botón del buzón con la mutación y la caché reales, sin un navegador.
  const { ProjectInbox } = load("../src/components/tracking/project-inbox.tsx", {
    "@/lib/query-keys": { QK },
    "@/lib/api/tracking": { createProjectMessageTask },
    "./project-inbox.module.css": {},
    "react/jsx-runtime": {
      ...runtime,
      jsx(type, props, key) {
        if (type === "button" && props["aria-label"] === "Crear tarea para mí desde el mensaje 44") click = props.onClick;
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

test("la respuesta vincula solo el mensaje antiguo elegido antes de volver a consultar el hilo", async () => {
  const { cache, convert } = inbox(async (project, message) => {
    assert.deepEqual([project, message], [9, 44]);
    return { task_id: 123 };
  });
  const team = QK.projectInbox(9, true);
  const original = structuredClone(cache.getQueryData(team));
  const client = structuredClone(cache.getQueryData(QK.projectInbox(9, false)));
  const expected = structuredClone(original);
  expected.pages[1][1].task_id = 123;

  // Sin una respuesta posterior del servidor, la asociación confirmada debe quedar visible.
  let atInvalidation;
  const thread = cache.getQueryCache().find({ queryKey: team, exact: true });
  const unsubscribe = cache.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.query === thread && event.action.type === "invalidate") {
      atInvalidation = structuredClone(thread.state.data);
    }
  });
  assert.equal(await convert(), null);
  unsubscribe();
  assert.deepEqual(atInvalidation, expected);
  assert.deepEqual(cache.getQueryData(team), expected);
  for (const key of [QK.projectInbox(9, false), QK.projectInbox(8, true)]) {
    assert.deepEqual(cache.getQueryData(key), key[2] === false ? client : original);
    assert.equal(cache.getQueryState(key).isInvalidated, false);
  }
});

test("una conversión fallida conserva las consultas previas", async () => {
  const failure = new Error("Fallo simulado");
  const { cache, convert } = inbox(async () => { throw failure; });
  const team = QK.projectInbox(9, true);
  const original = structuredClone(cache.getQueryData(team));
  assert.equal(await convert(), failure);
  assert.deepEqual(cache.getQueryData(team), original);
  for (const query of cache.getQueryCache().getAll()) assert.equal(query.state.isInvalidated, false);
});

test("el portal vuelve a consultar las tareas activas y permite reintentar tras un error", async () => {
  // El panel ya estaba abierto cuando falló la actualización periódica.
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
  const queryKey = QK.portalProjectTasks(9);
  cache.setQueryData(queryKey, []);
  await assert.rejects(cache.fetchQuery({ queryKey, queryFn: async () => { throw new Error("503"); } }), /503/);

  let retry;
  const tasks = [{ id: 123, title: "Entrega", status: "pending" }];
  const { ProjectTasks } = load("../src/app/(portal)/portal/projects/[projectId]/project-tasks.tsx", {
    "@/lib/query-keys": { QK },
    "@/lib/api/projects": { getProjectTasks: async (id) => {
      assert.equal(id, 9);
      return tasks;
    } },
    "./project-tasks.module.css": {},
    "react/jsx-runtime": {
      ...runtime,
      jsx(type, props, key) {
        if (type === "button" && props.children === "Reintentar") retry = props.onClick;
        return runtime.jsx(type, props, key);
      },
    },
  });
  const render = () => renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache },
    React.createElement(ProjectTasks, { projectId: 9 })));
  assert.match(render(), /No se pudieron cargar las tareas/);
  const { options } = cache.getQueryCache().find({ queryKey, exact: true });
  assert.equal(options.refetchInterval, 15_000);
  assert.ok(!options.refetchIntervalInBackground);
  retry();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(cache.getQueryData(queryKey), tasks);
  assert.match(render(), /Tarea #123/);
});

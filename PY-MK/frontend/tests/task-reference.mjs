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
const title = "Entrega del buzón";
const tasks = [123, 124].map((id) => ({ id, title, project_id: 9, assigned_user_id: 22, status: "pending" }));

function load(file, fixtures, createElement = React.createElement) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React, jsxFactory: "createElement", esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["exports", "require", "createElement"])(
    exports, (name) => fixtures[name] ?? require(name), createElement);
  return exports;
}

const { QK } = load("../src/lib/query-keys.ts", { "@/lib/auth": { getStoredUser: () => ({ id: 22 }) } });

function render(client, component, props) {
  return renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
    React.createElement(component, props)));
}

function textContent(html) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function checkReferences(client, component, props) {
  const text = textContent(render(client, component, props));
  assert.deepEqual(text.match(/Tarea #\d+ Entrega del buzón/g), ["Tarea #123 " + title, "Tarea #124 " + title]);
}

test("Mis tareas distingue dos títulos iguales y solo cambia el estado de la tarea elegida", async () => {
  const settled = Promise.withResolvers();
  const client = new QueryClient({
    mutationCache: new MutationCache({ onSettled: (_, error) => settled.resolve(error) }),
  });
  const me = { id: 22, role: "collaborator" };
  const github = { issues: [], unavailable_repositories: 0 };
  client.setQueryData(QK.me(), me);
  client.setQueryData(QK.myTasks(), tasks);
  client.setQueryData(QK.myGitHubTasks(me.id), github);
  const changes = [];
  const selectors = [];
  const { default: MyTasks } = load("../src/app/(admin)/dashboard/mis-tareas/page.tsx", {
    "@/lib/query-keys": { QK },
    "@/lib/api": { getMe: async () => me, updateMyTaskStatus: async (id, status) => changes.push([id, status]) },
    "@/lib/github-task-families": require("../src/lib/github-task-families.ts"),
    "@/lib/api/projects": { getMyGitHubTasks: async () => github },
    "@/lib/alerts": {},
    "./create-task-dialog": {},
  }, (type, props, ...children) => {
    if (type === "select" && props["aria-label"]?.startsWith("Estado de la tarea")) selectors.push(props);
    return React.createElement(type, props, ...children);
  });
  checkReferences(client, MyTasks);
  const labels = tasks.map(({ id }) => `Estado de la tarea ${id}, ${title}`);
  assert.deepEqual(selectors.map((s) => s["aria-label"]), labels);
  selectors[1].onChange({ target: { value: "done" } });
  assert.equal(await settled.promise, null);
  assert.deepEqual(changes, [[124, "done"]]);
});

test("la lista del portal muestra la referencia junto a cada título repetido", () => {
  const client = new QueryClient();
  client.setQueryData(QK.portalProjectTasks(9), tasks);
  const { ProjectTasks } = load("../src/app/(portal)/portal/projects/[projectId]/project-tasks.tsx", {
    "@/lib/query-keys": { QK },
    "@/lib/api/projects": {},
    "./project-tasks.module.css": {},
  });
  checkReferences(client, ProjectTasks, { projectId: 9 });
});

test("Ahora distingue las tareas en curso con el mismo título y responsable", () => {
  const client = new QueryClient();
  const person = "Ana Pérez";
  client.setQueryData(QK.tracking(9), {
    id: 9, progress_percent: 0, tasks_done: 0, tasks_total: tasks.length,
    phases: [], next_up: [], team: [], devices: [], updates: [],
    now: tasks.map(({ id, title }) => ({ task_id: id, title, person, phase: null })),
  });
  const { SeguimientoVista } = load("../src/components/tracking/seguimiento-vista.tsx", {
    "@/lib/query-keys": { QK },
    "./project-alliances": { ProjectAlliances: () => null },
    "./project-inbox": { ProjectInbox: () => null },
    "@/components/ui/modal": {}, "@/lib/alerts": {}, "@/lib/api/project-plan": {},
    "@/lib/api/tracking": {}, "@/lib/auth": {}, "@/lib/session-expired": {}, "@/lib/validation": {},
  });
  const html = render(client, SeguimientoVista, { proyectoId: 9, modo: "cliente" });
  const now = html.match(/<h3>Ahora<\/h3>(.*?)<\/section>/s)?.[1];
  assert.ok(now, "Falta la sección Ahora");
  const rows = [...now.matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map(([, row]) => textContent(row));
  assert.deepEqual(rows, tasks.map(({ id }) => `Tarea #${id} ${title} ${person}`));
});

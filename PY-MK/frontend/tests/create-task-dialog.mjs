import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const query = require("@tanstack/react-query");
const { QueryClient, QueryClientProvider } = query;
const forms = require("react-hook-form");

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

const userId = 22;
const { QK } = load("../src/lib/query-keys.ts", { "@/lib/auth": { getStoredUser: () => ({ id: userId }) } });
const team = [17, 38].map((id) => ({
  id: id + 100, project_id: 9, user_id: id, user_role_code: "collaborator", user_name: "Daniel Soto",
}));
const title = "Revisar la entrega";

async function submitTask(ownerId, latest) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(QK.projects(), [{ id: 9, name: "Piloto" }]);
  client.setQueryData(QK.projectMembers(9), team);
  const events = [];
  let submit, mutation;
  const { CreateTaskDialog } = load("../src/app/(admin)/dashboard/mis-tareas/create-task-dialog.tsx", {
    // El render estático no ejecuta los efectos que actualizan las opciones
    // de TanStack al cambiar de proyecto. Usa sus observadores con la selección actual.
    "@tanstack/react-query": {
      ...query,
      useQuery: (options) => new query.QueryObserver(client, options).getCurrentResult(),
      useMutation: (options) => {
        const observer = new query.MutationObserver(client, options);
        return { ...observer.getCurrentResult(), mutate: (input) => { mutation = observer.mutate(input); } };
      },
    },
    "@/components/ui/modal": { Modal: ({ children }) => children },
    "@/lib/query-keys": { QK },
    "@/lib/task-assignees": require("../src/lib/task-assignees.ts"),
    "@/lib/alerts": { notifyError() {}, notifySuccess() {} },
    "@/lib/api": {
      getProjects: async () => assert.fail("Los proyectos están en caché"),
      getProjectMembers: async (id) => {
        events.push(["equipo", id]);
        if (latest instanceof Error) throw latest;
        return latest;
      },
      createProjectTask: async (input) => {
        events.push(["crear", input]);
        return input;
      },
    },
    "react-hook-form": {
      useForm(options) { return forms.useForm({ ...options, defaultValues: { title, description: "" } }); },
    },
  }, (type, props, ...children) => {
    if (type === "label") {
      const [label, field] = children;
      if (label === "Proyecto" && !field.props.value) field.props.onChange({ target: { value: "9" } });
      if (label === "Responsable" && field.props.value !== ownerId) {
        const options = React.Children.toArray(field.props.children);
        if (options.some((option) => option.props.value === ownerId)) {
          field.props.onChange({ target: { value: String(ownerId) } });
        }
      }
    }
    if (type === "form") submit = props.onSubmit;
    return React.createElement(type, props, ...children);
  });
  renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
    React.createElement(CreateTaskDialog, { userId, onClose: () => events.push(["cerrar"]) })));
  await submit();
  assert.ok(mutation, "El formulario debe iniciar el guardado");
  return { events, error: await mutation.then(() => null, (error) => error) };
}

test("si el responsable deja el equipo no se crea la tarea para su homónimo ni para el administrador", async () => {
  const { events, error } = await submitTask(38, [team[0]]);
  assert.deepEqual(events, [["equipo", 9]]);
  assert.match(error.message, /responsable ya no está disponible/i);
});

test("si falla la verificación del equipo se conserva el diálogo sin enviar la tarea", async () => {
  const { events, error } = await submitTask(38, new Error("Sin respuesta"));
  assert.deepEqual(events, [["equipo", 9]]);
  assert.match(error.message, /no se pudo verificar el equipo/i);
});

test("verifica el equipo y crea una sola tarea para el colaborador seleccionado", async () => {
  const { events, error } = await submitTask(38, team);
  assert.equal(error, null);
  assert.deepEqual(events, [
    ["equipo", 9], ["crear", { project_id: 9, assigned_user_id: 38, expected_member_id: 138, title, description: null }], ["cerrar"],
  ]);
});

test("si el colaborador regresa al equipo se envía su nueva membresía al delegar", async () => {
  const rejoined = { ...team[1], id: 738 };
  const { events, error } = await submitTask(38, [team[0], rejoined]);
  assert.equal(error, null);
  assert.deepEqual(events, [
    ["equipo", 9], ["crear", { project_id: 9, assigned_user_id: 38, expected_member_id: 738, title, description: null }], ["cerrar"],
  ]);
});

test("al asignarse la tarea el administrador no necesita volver a consultar el equipo", async () => {
  const { events, error } = await submitTask(userId, []);
  assert.equal(error, null);
  assert.deepEqual(events, [
    ["crear", { project_id: 9, assigned_user_id: userId, title, description: null }], ["cerrar"],
  ]);
});

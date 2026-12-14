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
  compileFunction(outputText, ["exports", "require", "createElement", "React"])(
    exports, (name) => fixtures[name] ?? require(name), createElement, React);
  return exports;
}

const userId = 22;
const { QK } = load("../src/lib/query-keys.ts", { "@/lib/auth": { getStoredUser: () => ({ id: userId }) } });
const team = [17, 38].map((id) => ({
  id: id + 100, project_id: 9, user_id: id, user_role_code: "collaborator", user_name: "Daniel Soto",
}));
const title = "Revisar la entrega";

const ticket = { id: 7, title: "Renovar", kind: "ticket" };
const finding = { id: 7, title: "Renovar", kind: "finding", review_id: 44 };
const existing = { id: 8, assigned_user_id: 17, assigned_user_name: "Daniel Soto", project_id: 9, project_name: "Piloto", title, description: null, evidence: ticket };

async function submitTask(ownerId, latest, { task, selection, newTitle = title } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(QK.projects(), [{ id: 9, name: "Piloto" }]);
  client.setQueryData(QK.projectMembers(9), team);
  client.setQueryData(QK.taskEvidence(9), [ticket, finding]);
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
    "@/lib/task-evidence": require("../src/lib/task-evidence.ts"),
    "@/lib/task-assignees": require("../src/lib/task-assignees.ts"),
    "@/lib/alerts": { notifyError() {}, notifySuccess() {} },
    "@/lib/api": {
      getTaskEvidence: async () => [],
      getProjects: async () => assert.fail("Los proyectos están en caché"),
      getProjectMembers: async (id) => {
        events.push(["equipo", id]);
        if (latest instanceof Error) throw latest;
        return latest;
      },
      updateProjectTask: async (id, input) => {
        events.push(["editar", id, input]);
        return { ...task, ...input };
      },
      createProjectTask: async (input) => {
        events.push(["crear", input]);
        return input;
      },
    },
    "react-hook-form": {
      useForm(options) { return forms.useForm({ ...options, defaultValues: { title: newTitle, description: "" } }); },
    },
  }, (type, props, ...children) => {
    if (type === "label") {
      const [label, field] = children;
      if (label === "Ticket o hallazgo (opcional)" && selection !== undefined && field.props.value !== selection) {
        field.props.onChange({ target: { value: selection } });
      }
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
    React.createElement(CreateTaskDialog, { userId, task, onClose: () => events.push(["cerrar"]) })));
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

test("al editar, el gestor puede asumir una tarea sin presentar una membresía de colaborador", async () => {
  const { events, error } = await submitTask(userId, team, { task: existing });
  assert.equal(error, null);
  // El cliente HTTP omite claves sin valor al serializar el cuerpo de la petición.
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [["editar", 8, { assigned_user_id: userId }], ["cerrar"]]);
});

test("al crear puede vincular un hallazgo del proyecto sin confundirlo con un ticket del mismo número", async () => {
  const { events, error } = await submitTask(userId, team, { selection: "finding:7" });
  assert.equal(error, null);
  assert.deepEqual(events, [["crear", { project_id: 9, assigned_user_id: userId, title, description: null,
    ticket_id: null, finding_id: 7 }], ["cerrar"]]);
});

test("editar solo el título conserva tanto el responsable como cualquier evidencia que no sea visible", async () => {
  for (const evidence of [null, ticket]) {
    const { events, error } = await submitTask(17, team, { task: { ...existing, evidence }, newTitle: "Nuevo título" });
    assert.equal(error, null);
    assert.deepEqual(events, [["editar", 8, { title: "Nuevo título" }], ["cerrar"]]);
  }
});

test("reasignar y pasar de ticket a hallazgo verifica primero la membresía nueva", async () => {
  const { events, error } = await submitTask(38, team, { task: existing, selection: "finding:7" });
  assert.equal(error, null);
  assert.deepEqual(events, [["equipo", 9], ["editar", 8, { assigned_user_id: 38, expected_member_id: 138,
    ticket_id: null, finding_id: 7 }], ["cerrar"]]);
});

test("quitar un vínculo es una acción explícita y se pueden seguir usando tareas sin vínculo", async () => {
  const { events, error } = await submitTask(17, team, { task: existing, selection: "" });
  assert.equal(error, null);
  assert.deepEqual(events, [["editar", 8, { ticket_id: null, finding_id: null }], ["cerrar"]]);
});

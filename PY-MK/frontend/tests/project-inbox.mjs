import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const reactQuery = require("@tanstack/react-query");
const { MutationObserver, QueryClient, QueryClientProvider } = reactQuery;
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
  const clicks = new Map();
  const observers = [];
  const refs = [];
  const effects = [];
  let mutationIndex, refIndex, result;
  const cache = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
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

  // El render estático no conserva hooks ni ejecuta efectos. Mantener los observadores
  // reales de TanStack y las referencias entre lecturas para simular el sondeo.
  const { ProjectInbox } = load("../src/components/tracking/project-inbox.tsx", {
    react: {
      ...React,
      useRef: (current) => refs[refIndex++] ??= { current },
      useEffect: (effect) => effects.push(effect),
    },
    "@tanstack/react-query": {
      ...reactQuery,
      useMutation(options) {
        const observer = observers[mutationIndex++] ??= new MutationObserver(cache, options);
        observer.setOptions(options);
        return {
          ...observer.getCurrentResult(),
          mutate: (id) => { result = observer.mutate(id).then(() => null, (error) => error); },
        };
      },
    },
    "@/lib/query-keys": { QK },
    "@/lib/api/tracking": { createProjectMessageTask },
    "./project-meeting": require("../src/components/tracking/project-meeting.ts"),
    "./project-inbox.module.css": {},
    "react/jsx-runtime": {
      ...runtime,
      jsx(type, props, key) {
        const match = type === "button" && props["aria-label"]?.match(/^Crear tarea para mí desde el mensaje (\d+)$/);
        if (match) clicks.set(Number(match[1]), props.onClick);
        return runtime.jsx(type, props, key);
      },
    },
  });
  function render() {
    mutationIndex = refIndex = 0;
    clicks.clear();
    const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache },
      React.createElement(ProjectInbox, { projectId: 9, team: true })));
    for (const effect of effects.splice(0)) effect();
    return html;
  }
  render();
  return { cache, render, convert(id = 44) { clicks.get(id)(); return result; } };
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

test("una lectura del mismo mensaje recupera la respuesta perdida y actualiza las tres vistas una sola vez", async () => {
  const failure = new Error("Respuesta perdida");
  let posts = 0;
  const { cache, convert, render } = inbox(async () => { posts++; throw failure; });
  const team = QK.projectInbox(9, true);
  const confirm = (key, id, task_id) => {
    const next = structuredClone(cache.getQueryData(key));
    next.pages[1].find((message) => message.id === id).task_id = task_id;
    cache.setQueryData(key, next);
    return render();
  };

  assert.equal(await convert(), failure);
  assert.match(render(), /No pudimos crear la tarea/);
  assert.match(confirm(QK.projectInbox(8, true), 44, 120), /No pudimos crear la tarea/);
  assert.match(confirm(QK.projectInbox(9, false), 44, 121), /No pudimos crear la tarea/);
  assert.match(confirm(team, 45, 122), /No pudimos crear la tarea/);
  for (const query of cache.getQueryCache().getAll()) assert.equal(query.state.isInvalidated, false);

  const html = confirm(team, 44, 123);
  assert.match(html, /Tarea #123 vinculada al mensaje/);
  assert.doesNotMatch(html, /No pudimos crear la tarea|Crear tarea para mí desde el mensaje 44/);
  for (const queryKey of [...lists, QK.tracking(9)]) {
    assert.equal(cache.getQueryState(queryKey).isInvalidated, true, JSON.stringify(queryKey));
    await cache.fetchQuery({ queryKey, queryFn: async () => [{ id: 123 }] });
  }
  confirm(team, 43, 124);
  for (const query of cache.getQueryCache().getAll()) assert.equal(query.state.isInvalidated, false);
  assert.equal(posts, 1);
});

test("recuperar una tarea anterior conserva el aviso de otra conversión fallida", async () => {
  const failure = new Error("Respuesta perdida");
  const { cache, convert, render } = inbox(async () => { throw failure; });
  assert.equal(await convert(44), failure);
  render();
  assert.equal(await convert(45), failure);
  const team = QK.projectInbox(9, true);
  const data = structuredClone(cache.getQueryData(team));
  data.pages[1][1].task_id = 123;
  cache.setQueryData(team, data);
  const html = render();
  assert.match(html, /Tarea #123 vinculada/);
  assert.match(html, /No pudimos crear la tarea/);
  assert.match(html, /Crear tarea para mí desde el mensaje 45/);
  assert.equal(cache.getQueryState(QK.myTasks()).isInvalidated, true);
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

test("solo el equipo compone avisos y ambos lados leen la misma tarjeta con enlace y calendario", () => {
  const meeting = require("../src/components/tracking/project-meeting.ts");
  const body = meeting.meetingText({
    subject: "Revisión del alcance", day: "2099-12-31", time: "23:45",
    duration: "45", medium: "Microsoft Teams", link: "https://example.org/sala",
  });
  const message = { id: 1, from_team: true, created_at: "2026-12-14T15:03:00Z", body, task_id: null };
  const cache = new QueryClient();
  const { ProjectInbox } = load("../src/components/tracking/project-inbox.tsx", {
    "@/lib/query-keys": { QK }, "@/lib/api/tracking": {}, "./project-inbox.module.css": {},
    "./project-meeting": meeting,
  });

  for (const team of [true, false]) {
    cache.setQueryData(QK.projectInbox(9, team), {
      pages: [[message, { ...message, id: 2, from_team: false }, { ...message, id: 3, body: body.replace("https:", "http:") }]],
      pageParams: [null],
    });
    const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache },
      React.createElement(ProjectInbox, { projectId: 9, team })));
    assert.equal(html.includes("Aviso de reunión"), team);
    assert.equal(html.includes("Crear tarea para mí"), team);
    assert.ok(html.includes(team ? "Responder al cliente" : "Escribir al equipo"));
    assert.match(html, /El equipo y el cliente comparten este buzón/);
    assert.equal(html.match(/Añadir al calendario/g)?.length, 1);
    assert.equal(html.match(/<a href=/g)?.length, 1);
    assert.match(html, /href="https:\/\/example.org\/sala" target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /31 de diciembre de 2099/);
    assert.match(html, /45 min · Microsoft Teams/);
    assert.equal(html.match(/Reunión de proyecto/g)?.length, 2);
  }
});

test("en solo lectura se conservan el hilo, las tareas vinculadas y el calendario sin ofrecer escrituras", () => {
  const meeting = require("../src/components/tracking/project-meeting.ts");
  const body = meeting.meetingText({
    subject: "Revisión de la entrega", day: "2099-12-31", time: "10:30",
    duration: "30", medium: "Sala virtual", link: "https://example.org/sala",
  });
  const notice = { id: 2, from_team: true, created_at: "2026-12-14T15:03:00Z", body, task_id: null };
  const cache = new QueryClient();
  cache.setQueryData(QK.projectInbox(9, true), {
    pages: [[{ ...notice, id: 1, body: "Entrega confirmada", task_id: 123 }, notice]],
    pageParams: [null],
  });
  const { ProjectInbox } = load("../src/components/tracking/project-inbox.tsx", {
    "@/lib/query-keys": { QK }, "@/lib/api/tracking": {}, "./project-inbox.module.css": {},
    "./project-meeting": meeting,
  });
  const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache },
    React.createElement(ProjectInbox, { projectId: 9, team: true, readOnly: true })));
  assert.match(html, /Entrega confirmada/);
  assert.match(html, /Tarea #123 vinculada/);
  assert.match(html, /Revisión de la entrega/);
  assert.match(html, /href="https:\/\/example.org\/sala"/);
  assert.match(html, /Añadir al calendario/);
  assert.doesNotMatch(html, /<form|<textarea|Enviar mensaje|Aviso de reunión|Crear tarea para mí/);
});

test("el equipo conoce quién verá los mensajes y avisos antes de publicarlos", () => {
  const cache = new QueryClient();
  cache.setQueryData(QK.projectInbox(9, true), { pages: [[]], pageParams: [null] });
  const state = [];
  let index, openMeeting;
  const { ProjectInbox } = load("../src/components/tracking/project-inbox.tsx", {
    "@/lib/query-keys": { QK }, "@/lib/api/tracking": {}, "./project-inbox.module.css": {},
    "./project-meeting": require("../src/components/tracking/project-meeting.ts"),
    react: {
      ...React,
      useState(initial) {
        const slot = index++;
        state[slot] ??= initial;
        return [state[slot], (value) => { state[slot] = value; }];
      },
    },
    "react/jsx-runtime": {
      ...runtime,
      jsxs(type, props, key) {
        if (type === "button" && props.children.includes(" Aviso de reunión")) openMeeting = props.onClick;
        return runtime.jsxs(type, props, key);
      },
    },
  });
  for (const hasClient of [false, true]) {
    state.length = 0;
    const render = () => {
      index = 0;
      openMeeting = undefined;
      return renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache },
        React.createElement(ProjectInbox, { projectId: 9, team: true, hasClient })));
    };
    const message = render();
    assert.ok(message.includes(hasClient ? "Responder al cliente" : "Escribir al equipo"));
    assert.match(message, /<textarea[^>]+aria-describedby=/);
    openMeeting();
    const meeting = render();
    assert.match(meeting, /<fieldset[^>]+aria-describedby=/);
    assert.match(meeting, /Publicar aviso de reunión/);
    assert.match(meeting, /sin enviar invitaciones externas ni crear una sala/);
    for (const html of [message, meeting]) {
      if (hasClient) {
        assert.match(html, /El equipo y el cliente comparten este buzón/);
      } else {
        assert.match(html, /solo el equipo ve este buzón/);
        assert.match(html, /Si se asigna un cliente, también podrá leer el historial/);
        assert.doesNotMatch(html, /Responder al cliente|El cliente verá|el cliente comparten/);
      }
    }
  }
});

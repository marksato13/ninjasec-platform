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
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
      },
    });
    compiled.set(file, compileFunction(outputText, ["require", "exports"]));
  }
  const exports = {};
  compiled.get(file)(name => fixtures[name] ?? require(name), exports);
  return exports;
}

class ApiError extends Error {
  constructor(status) {
    super("Error simulado");
    this.status = status;
  }
}

function find(node, type, label = "") {
  if (!React.isValidElement(node)) return;
  if (node.type === type && (!label || React.Children.toArray(node.props.children).join("").includes(label))) return node;
  for (const child of React.Children.toArray(node.props.children)) {
    const match = find(child, type, label);
    if (match) return match;
  }
}

// Mantener los hooks entre interacciones y ejecutar el cliente de habilidades con transporte simulado.
function screen({ viewer = 7, supervisor = true, grant = true, size = 1, confirm, send } = {}) {
  const issued = [], dialogs = [], invalidations = [], state = [];
  const certs = [
    { id: 1, user_id: 8, name: "Redes", issuer: "Instituto", status: "pending" },
    { id: 2, user_id: 9, name: "Gestión", status: "pending" },
    { id: 3, user_id: 7, name: "Propia", status: "pending" },
    { id: 4, user_id: 8, name: "Finalizada", status: "approved" },
  ];
  const skills = Array.from({ length: size }, (_, i) => ({
    id: i + 1, user_id: 8, skill_name: `Linux ${i + 1}`, level: "3", status: "pending",
  }));
  skills.push({ id: 300, user_id: 7, status: "pending" }, { id: 301, user_id: 8, status: "rejected" });
  const team = [
    { user_id: 7, full_name: "Yo", role: "admin" },
    { user_id: 8, full_name: "Rosa", role: "collaborator" },
    { user_id: 9, full_name: "Alonso", role: "admin" },
  ];
  let cursor = 0, cleanup;
  const api = load("lib/api/skills.ts", {
    "@/lib/auth": {}, "@/lib/session-expired": {},
    "./client": {
      async request(path, { method, body }) {
        issued.push({ path, method, body: JSON.parse(body) });
        await send?.(path, issued.length);
        const target = (path.startsWith("/skills") ? skills : certs).find(row => path.endsWith(`/${row.id}/verify`));
        return { ...target, status: "approved" };
      },
    },
  });
  const fixtures = {
    "@/lib/api": api,
    "@/lib/query-keys": load("lib/query-keys.ts", { "@/lib/auth": {} }),
    "@/lib/alerts": {
      confirmApprove: options => {
        dialogs.push(options);
        return confirm ? confirm() : true;
      },
    },
    "@/lib/session-expired": { ApiError },
    react: {
      useState(initial) {
        const n = cursor++;
        if (!(n in state)) state[n] = initial;
        return [state[n], next => { state[n] = typeof next === "function" ? next(state[n]) : next; }];
      },
      useRef(initial) {
        const n = cursor++;
        return state[n] ??= { current: initial };
      },
      useLayoutEffect(effect) {
        cleanup?.();
        cleanup = effect();
      },
    },
    "@tanstack/react-query": {
      useQuery({ queryKey: [name, group] }) {
        const data = name === "user-skills" ? skills : group === "matrix" ? team : certs;
        return { isSuccess: true, data };
      },
      useMutation: () => ({ isPending: false }),
      useQueryClient: () => ({
        invalidateQueries: ({ queryKey }) => invalidations.push(queryKey),
      }),
    },
    "@/components/ui/empty-state": { EmptyState: () => null },
    "@/components/ui/marca-icono": { ConMarca: ({ nombre }) => nombre },
    "./credencial": { Credencial: ({ children }) => children },
    "./mis-skills": { Nivel: () => null },
    "./formacion.module.css": {},
  };
  fixtures["./use-batch-approval"] = load("components/formacion/use-batch-approval.ts", fixtures);
  const { Validar } = load("components/formacion/validar.tsx", fixtures);
  const render = () => {
    cursor = 0;
    return Validar({ batchViewer: viewer, puedeValidar: supervisor, puedeValidarCertificaciones: grant });
  };
  return {
    issued, dialogs, invalidations, certs, skills, api,
    html: () => renderToStaticMarkup(render()),
    button: label => find(render(), "button", label).props,
    check: () => find(render(), "input").props.onChange(),
    filter: value => find(render(), "select").props.onChange({ target: { value } }),
    unmount: () => cleanup(),
  };
}

test("El delegado marca solo certificaciones de colaboradores. Sin perfil o permiso se oculta el lote", async () => {
  const delegated = screen({ supervisor: false });
  const html = delegated.html();
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 1);
  assert.match(html, /Seleccionar Certificación · Redes · Instituto · Rosa/);
  delegated.check();
  assert.match(delegated.html(), /1 de 20 seleccionados/);
  await delegated.button("Aprobar selección").onClick();
  assert.deepEqual(delegated.issued, [{
    path: "/user-certifications/1/verify", method: "POST", body: { status: "approved", only_if_pending: true },
  }]);
  for (const options of [{ supervisor: false, grant: false }, { viewer: null }]) {
    assert.doesNotMatch(screen(options).html(), /Aprobación en lote|type="checkbox"/);
  }
});

test("El lote distingue IDs compartidos, omite decisiones previas y registros propios, y exige confirmación", async () => {
  const view = screen({ confirm: () => false });
  view.button("Marcar visibles").onClick();
  const html = view.html();
  assert.match(html, /3 de 20 seleccionados/);
  assert.match(html, /Revisa tu selección.*Redes.*Gestión.*Linux 1/);
  assert.doesNotMatch(html, /Seleccionar [^"]*Propia|Finalizada/);
  assert.deepEqual(view.issued, []);
  await view.button("Aprobar selección").onClick();
  assert.equal(view.dialogs[0].confirmText, "Confirmar aprobación");
  assert.match(view.dialogs[0].text, /Certificaciones: 2. Habilidades: 1/);
  assert.deepEqual(view.issued, []);
  view.button("Limpiar selección").onClick();
  assert.doesNotMatch(view.html(), /Aprobar selección/);
});

test("Cambiar de filtro revoca la selección y el control masivo limita el envío a 20", async () => {
  const view = screen({ size: 22 });
  view.check();
  view.filter("skill");
  assert.match(view.html(), /0 de 20 seleccionados/);
  view.button("Marcar los primeros 20").onClick();
  assert.match(view.html(), /20 de 20 seleccionados/);
  await view.button("Aprobar selección").onClick();
  assert.equal(view.issued.length, 20);
  assert.ok(view.issued.every(({ path, body }) => path.startsWith("/skills/") && body.only_if_pending === true));
  assert.equal(new Set(view.issued.map(item => item.path)).size, 20);
  view.filter("all");
  assert.match(view.html(), /0 de 20 seleccionados/);
});

test("Un doble clic abre una sola confirmación y muestra el progreso de las decisiones secuenciales", async () => {
  const gate = Promise.withResolvers();
  const started = Promise.withResolvers();
  const view = screen({ send: (_path, n) => {
    if (n === 2) {
      started.resolve();
      return gate.promise;
    }
  } });
  view.button("Marcar visibles").onClick();
  const approve = view.button("Aprobar selección").onClick;
  const task = approve();
  await approve();
  await started.promise;
  assert.equal(view.dialogs.length, 1);
  assert.equal(view.issued.length, 2);
  assert.match(view.html(), /Procesados 1 de 3.*<progress.*value="1" max="3"/);
  assert.equal(view.button("Limpiar selección").disabled, true);
  gate.resolve();
  await task;
  assert.match(view.html(), /Aprobados · 3/);
  assert.deepEqual(view.invalidations, [["certifications"], ["user-skills"], ["approvals", "pending-count"]]);
});

test("El reintento conserva solo fallos temporales y vuelve a pedir confirmación", async () => {
  const view = screen({ send: (_path, n) => {
    if (n === 2) throw new ApiError(409);
    if (n === 3) throw new ApiError(503);
  } });
  view.button("Marcar visibles").onClick();
  await view.button("Aprobar selección").onClick();
  assert.match(view.html(), /Aprobados · 1.*Sin aprobar · 2.*Ya no está pendiente.*Puedes reintentar/);
  await view.button("Reintentar fallidos").onClick();
  assert.equal(view.dialogs.length, 2);
  assert.deepEqual(view.issued.map(call => call.path), [
    "/user-certifications/1/verify", "/user-certifications/2/verify",
    "/skills/user-skills/1/verify", "/skills/user-skills/1/verify",
  ]);
  assert.doesNotMatch(view.html(), /Reintentar fallidos/);
});

test("Un registro que cambió o un permiso denegado no se reintentan", async () => {
  const confirmation = Promise.withResolvers();
  const view = screen({ confirm: () => confirmation.promise, send: () => { throw new ApiError(403); } });
  view.button("Marcar visibles").onClick();
  const pending = view.button("Aprobar selección").onClick();
  view.certs[0].name = "Otro contenido";
  view.skills[0].status = "approved";
  view.html();
  confirmation.resolve(true);
  await pending;
  assert.deepEqual(view.issued.map(call => call.path), ["/user-certifications/2/verify"]);
  assert.match(view.html(), /El registro cambió.*No tienes permiso/);
  assert.doesNotMatch(view.html(), /Reintentar fallidos/);
});

test("Salir de la bandeja al confirmar cancela el envío. La decisión individual conserva su contrato", async () => {
  const confirmation = Promise.withResolvers();
  const view = screen({ confirm: () => confirmation.promise });
  view.check();
  const pending = view.button("Aprobar selección").onClick();
  view.unmount();
  confirmation.resolve(true);
  await pending;
  assert.deepEqual(view.issued, []);
  await view.api.verifyUserSkill(1, "rejected", "Revisar nivel");
  await view.api.verifyUserCertification(1, "approved");
  assert.deepEqual(view.issued.map(call => call.body), [
    { status: "rejected", rejection_reason: "Revisar nivel" }, { status: "approved" },
  ]);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
const file = "../src/components/tracking/project-alliances.tsx";
const { outputText } = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
  fileName: file,
  compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.React, jsxFactory: "createElement", esModuleInterop: true,
  },
});

const project = {
  can_manage: false,
  can_view_finances: true,
  partners: [],
  assignments: [
    { id: 8, partner_id: 2, partner_name: "Textil" },
    { id: 9, partner_id: 1, partner_name: "Mallas" },
    { id: 12, partner_id: 2, partner_name: "Textil" },
  ],
  deliveries: [
    { id: 1, title: "Entrega piloto", assignment_id: 9, shared: false },
    { id: 2, title: "Entrega piloto", assignment_id: 8, shared: true },
    { id: 3, title: "Entrega externa", assignment_id: 77, shared: true },
    { id: 4, title: "Entrega restringida", assignment_id: 77, shared: false },
  ],
  settlements: [
    { id: 3, concept: "Importe de otro contrato", amount_minor: 500, currency: "PEN", assignment_id: 77 },
    { id: 1, concept: "Primer abono", amount_minor: 700, currency: "PEN", assignment_id: 8 },
    { id: 2, concept: "Segundo abono", amount_minor: 800, currency: "USD", assignment_id: 9 },
  ],
};

class ApiError extends Error {}

function render({ role = "partner", data = project, selected = "", delivery = "", errorStatus, readOnly, openFinance = false } = {}) {
  const viewer = { id: 25, role };
  const portalViewer = role === "partner" ? viewer : undefined;
  const key = ["project-alliances", 7, role !== "client", 25, role];
  const client = new QueryClient();
  client.setQueryData(key, data);
  if (errorStatus) client.getQueryCache().find({ queryKey: key }).setState({
    status: "error", error: Object.assign(new ApiError(), { status: errorStatus }),
  });
  const unexpectedQuery = () => assert.fail("No se esperaban consultas");
  const fixtures = {
    "@/lib/query-keys": { QK: { projectAlliances: (...args) => ["project-alliances", ...args], users: () => ["users"] } },
    "@/lib/api/alliances": { getAllianceProject: unexpectedQuery },
    "@/lib/api/users": { getUsers: unexpectedQuery },
    "@/lib/auth": { getStoredUser: () => viewer },
    "@/lib/session-expired": { ApiError },
    "@/lib/settlement-amount": {},
    "./project-alliances.module.css": {},
    "./project-profit": { ProjectProfit: ({ manage }) => React.createElement("div", { "data-profit": manage ? "admin" : "partner" }) },
  };
  // Ejercitar el onChange del filtro durante el render estático, sin tocar los formularios.
  let changed = false;
  let deliveryChosen = false;
  let opened = false;
  function createElement(type, props, ...children) {
    if (type === "button" && openFinance && !opened && props?.["aria-expanded"] === false) {
      opened = true;
      props.onClick();
    }
    if (type === "select" && selected && !changed && props?.onChange) {
      changed = true;
      props.onChange({ currentTarget: { value: selected }, target: { value: selected } });
    }
    if (type === "select" && props?.name === "assignment" && delivery && !deliveryChosen && props.onChange) {
      deliveryChosen = true;
      props.onChange({ currentTarget: { value: delivery }, target: { value: delivery } });
    }
    return React.createElement(type, props, ...children);
  }
  const exports = {};
  compileFunction(outputText, ["exports", "require", "createElement", "React"])(
    exports, (name) => fixtures[name] ?? require(name), createElement, React);
  const html = renderToStaticMarkup(React.createElement(QueryClientProvider, { client },
    React.createElement(exports.ProjectAlliances, { projectId: 7, team: role !== "client", portalViewer, readOnly })));
  if (selected) assert.ok(changed);
  if (delivery) assert.ok(deliveryChosen);
  if (openFinance) assert.ok(opened);
  const rows = [...html.matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)].map(([, row]) =>
    row.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  return { html, rows, loadsUsers: client.getQueryCache().find({ queryKey: ["users"] })?.options.enabled };
}

test("las entregas y liquidaciones identifican al aliado por asignación, sin atribuir la entrega ajena", () => {
  for (const role of ["partner", "admin"]) {
    const { html, rows } = render({ role, data: { ...project, can_manage: role === "admin" }, openFinance: role === "admin" });
    assert.match(html, /Filtrar por asignación/);
    assert.doesNotMatch(html, /#77|Importe de otro contrato|Entrega restringida/);
    const deliveries = rows.filter((row) => row.includes("Entrega piloto"));
    assert.equal(deliveries.length, 2);
    assert.ok(deliveries.some((row) => row.includes("Mallas · #9") && row.includes("Interna")));
    assert.ok(deliveries.some((row) => row.includes("Textil · #8") && row.includes("Visible al cliente")));
    assert.ok(rows.some((row) => row.includes("Primer abono") && row.includes("Textil · #8")));
    assert.ok(rows.some((row) => row.includes("Segundo abono") && row.includes("Mallas · #9")));
    assert.ok(rows.some((row) => row.includes("Entrega externa") && !/Textil|Mallas/.test(row)));
  }
});

test("el filtro separa contratos de una empresa y mantiene la correspondencia entre entrega y liquidación", () => {
  const { rows, html } = render({ selected: "8" });
  assert.equal(rows.filter((row) => row.includes("Entrega piloto")).length, 1);
  assert.match(html, /Primer abono/);
  assert.doesNotMatch(html, /Interna|Entrega externa|Segundo abono/);
  const empty = render({ selected: "12" }).html;
  assert.match(empty, /Esta asignación no tiene entregas/);
  assert.match(empty, /Esta asignación no tiene liquidaciones registradas/);
  assert.doesNotMatch(empty, /Entrega piloto|Entrega externa|abono/);
});

test("una selección que ya no existe vuelve a todas las asignaciones disponibles", () => {
  const data = { ...project, assignments: [project.assignments[1]], deliveries: project.deliveries.slice(0, 1) };
  const { html } = render({ data, selected: "8" });
  assert.match(html, /Entrega piloto/);
  assert.match(html, /Segundo abono/);
  assert.doesNotMatch(html, /#8|Textil|Primer abono|Importe de otro contrato/);
});

test("el cliente recibe únicamente los títulos compartidos sin filtro ni importes", () => {
  const { html, rows } = render({ role: "client" });
  assert.deepEqual(rows, ["Entrega piloto", "Entrega externa"]);
  assert.doesNotMatch(html, /<select|Textil|Mallas|#\d|abono|Liquidaciones|Interna/);
  assert.equal(render({ role: "client", data: { ...project, deliveries: [project.deliveries[0]] } }).html, "");
});

test("si falla la revalidación se ocultan las filas previas y el filtro", () => {
  const { html, rows } = render({ errorStatus: 503 });
  assert.match(html, /Reintentar/);
  assert.deepEqual(rows, []);
  assert.doesNotMatch(html, /<select|Textil|Mallas|#\d|abono/);
});

test("la lectura mantiene el historial sin consultar usuarios ni ofrecer formularios o gestión de reparto", () => {
  const data = { ...project, can_manage: true };
  const manager = render({ role: "admin", data, openFinance: true });
  assert.equal(manager.loadsUsers, true);
  assert.match(manager.html, /Registrar aliado/);
  assert.match(manager.html, /data-profit="admin"/);
  const reader = render({ role: "admin", data, readOnly: true, openFinance: true });
  assert.equal(reader.loadsUsers, false);
  assert.deepEqual(reader.rows, manager.rows);
  assert.match(reader.html, /Filtrar por asignación/);
  assert.doesNotMatch(reader.html, /<form|data-profit=/);
  const partner = render({ readOnly: true });
  assert.match(partner.html, /data-profit="partner"/);
  assert.doesNotMatch(partner.html, /<form/);
});

test("sin permiso financiero, la gestión conserva entregas y no expone liquidaciones de una consulta anterior", () => {
  for (const can_view_finances of [false, undefined]) {
    const data = { ...project, can_manage: true, can_view_finances };
    const { html, loadsUsers } = render({ role: "admin", data, selected: "8" });
    assert.equal(loadsUsers, true);
    assert.match(html, /Registrar aliado/);
    assert.match(html, /Registrar entrega/);
    assert.match(html, /1 entrega/);
    assert.doesNotMatch(html, /finanzas|liquidaci|abono|importe|moneda|data-profit/i);
    const partner = render({ data: { ...data, can_manage: false } });
    assert.match(partner.html, /Entrega piloto/);
    assert.doesNotMatch(partner.html, /finanzas|liquidaci|abono|importe|moneda|data-profit|<form/i);
  }
});

test("el equipo abre Finanzas antes de montar el reparto y ve las liquidaciones de la asignación elegida", () => {
  const data = { ...project, can_manage: true };
  for (const role of ["admin", "super_admin"]) {
    const closed = render({ role, data }).html;
    assert.match(closed, /aria-expanded="false"[^>]*>Finanzas/);
    assert.doesNotMatch(closed, /liquidaci|abono|importe|moneda|data-profit/i);
    const opened = render({ role, data, selected: "9", openFinance: true }).html;
    assert.match(opened, /aria-expanded="true"/);
    assert.match(opened, /1 liquidación/);
    assert.match(opened, /Segundo abono/);
    assert.match(opened, /Registrar liquidación/);
    assert.match(opened, /data-profit="admin"/);
    assert.doesNotMatch(opened, /Primer abono|Importe de otro contrato/);
  }
});

test("si falla la revalidación del equipo, se retiran también los importes y el reparto", () => {
  const { html } = render({ role: "admin", data: { ...project, can_manage: true }, errorStatus: 403 });
  assert.match(html, /Reintentar/);
  assert.doesNotMatch(html, /finanzas|liquidaci|abono|importe|moneda|data-profit|<form/i);
});

test("el 404 sin asignación de equipo omite el panel y conserva los avisos de revocación o fallos reales", () => {
  assert.equal(render({ role: "collaborator", errorStatus: 404 }).html, "");
  assert.equal(render({ role: "admin", readOnly: true, errorStatus: 404 }).html, "");
  assert.match(render({ role: "admin", errorStatus: 404 }).html, /Reintentar/);
  assert.match(render({ role: "client", errorStatus: 404 }).html, /Reintentar/);
  for (const errorStatus of [403, 404]) {
    assert.match(render({ role: "partner", errorStatus }).html, /Este proyecto ya no está disponible/);
  }
  for (const errorStatus of [403, 503]) {
    assert.match(render({ role: "collaborator", errorStatus }).html, /Reintentar/);
  }
});

function assignmentForms(assignments, delivery) {
  const data = { ...project, assignments, can_manage: true };
  const { html } = render({ role: "admin", data, delivery, openFinance: true });
  const forms = [...html.matchAll(/<form\b[^>]*>.*?<\/form>/gs)]
    .map(([form]) => form).filter((form) => form.includes('name="assignment"'));
  assert.equal(forms.length, 2);
  return forms;
}

test("elegir una entrega no cambia la liquidación aunque se reordenen los destinos", () => {
  const [delivery, payment] = assignmentForms([...project.assignments].reverse(), "9");
  assert.match(delivery, /<option [^>]*selected=""[^>]*>Mallas · #9/);
  assert.match(payment, /<option [^>]*selected=""[^>]*>Selecciona una asignación/);
});

test("retirar el destino exige volver a elegir, incluso si todas las asignaciones desaparecen", () => {
  for (const assignments of [[project.assignments[0]], []]) {
    const [delivery, payment] = assignmentForms(assignments, "9");
    assert.match(delivery, /role="alert".*ya no está disponible/);
    assert.doesNotMatch(payment, /role="alert"/);
    for (const form of [delivery, payment]) {
      assert.match(form, /<select [^>]*name="assignment"[^>]*required/);
      assert.match(form, /<option [^>]*selected=""[^>]*>Selecciona una asignación/);
      if (!assignments.length) assert.match(form, /<button [^>]*disabled/);
    }
  }
});

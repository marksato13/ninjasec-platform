import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const folder = "app/(admin)/dashboard/compliance/";

// Ejecuta los componentes reales con respuestas locales y sin iniciar Next.js.
function load(file, fixtures = {}) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(name => fixtures[name] ?? require(name), exports);
  return exports;
}

const controls = load(folder + "controls.ts");
const { emptyFilters, filterControls, controlChanges, controlSchema } = controls;
const control = {
  control_id: 42, code: "A.5.10", title: "Gestión de activos", category: "Organizational",
  applicability: "applicable", implementation_status: "implemented", maturity_level: 4,
  justification: null, responsible_user_id: 19, target_date: "2027-01-01",
};
const excluded = {
  ...control, control_id: 43, code: "A.5.9", applicability: "not_applicable", justification: "Proveedor externo",
};
const summary = {
  client_id: 7, framework: "ISO/IEC 27001:2022", total_controls: 3,
  applicable_controls: 2, implemented_controls: 1, compliance_percentage: 50,
  controls: [control, excluded, {
    ...control, control_id: 44, code: "A.6.2", title: "Contratos", category: "People", implementation_status: "planned",
  }],
};

test("Orden natural del Anexo A, búsqueda por código o título y filtros combinados", () => {
  const codes = filters => filterControls(summary.controls, { ...emptyFilters, ...filters }).map(row => row.code);
  assert.deepEqual(codes({}), ["A.5.9", "A.5.10", "A.6.2"]);
  assert.equal(summary.controls[0].code, "A.5.10");
  assert.deepEqual(codes({ search: " a.5.9 " }), ["A.5.9"]);
  assert.deepEqual(codes({ search: "GESTION", state: "implemented", category: "Organizational" }), ["A.5.10"]);
  assert.deepEqual(codes({ search: "activos", category: "People" }), []);
  assert.deepEqual(codes({ state: "applicable" }), ["A.5.10", "A.6.2"]);
  assert.deepEqual(codes({ state: "not_applicable" }), ["A.5.9"]);
});

test("Solo se admite madurez entera entre 0 y 5, con estado válido y justificación si se excluye", () => {
  const draft = { ...control, justification: "" };
  for (const maturity_level of [-1, 0.5, 6, "3", null]) {
    assert.equal(controlSchema.safeParse({ ...draft, maturity_level }).success, false);
  }
  for (const maturity_level of [0, 5]) {
    assert.equal(controlSchema.safeParse({ ...draft, maturity_level }).success, true);
  }
  assert.equal(controlSchema.safeParse({ ...draft, implementation_status: "unknown" }).success, false);
  for (const justification of [null, "", "  \n "]) {
    assert.equal(controlSchema.safeParse({ ...excluded, justification }).success, false);
  }
});

test("El PUT conserva datos ajenos a la edición, permite volver a aplicar y limpiar el motivo", () => {
  const draft = controlSchema.parse({ ...control, justification: "" });
  assert.deepEqual(controlChanges(control, draft), {});
  assert.deepEqual(controlChanges(control, { ...draft, maturity_level: 0, implementation_status: "partial" }),
    { maturity_level: 0, implementation_status: "partial" });
  assert.deepEqual(controlChanges(control, controlSchema.parse({ ...excluded, maturity_level: 0, justification: "  Tercerizado " })),
    { applicability: "not_applicable", justification: "Tercerizado" });
  assert.deepEqual(controlChanges(excluded, draft), { applicability: "applicable", justification: null });
});

test("Las lecturas y escrituras se dirigen al cliente elegido y rechazan resúmenes cruzados o incompletos", async () => {
  const requests = [];
  const api = load("lib/api/compliance.ts", {
    "./client": { request: async (...args) => {
      requests.push(args);
      return args[0].endsWith("=8") ? { ...summary, client_id: 8, controls: [] } : summary;
    } },
  });
  assert.equal(await api.getComplianceSoa(7), summary);
  await api.updateControlStatus(7, 42, { maturity_level: 3 });
  assert.deepEqual(requests, [
    ["/compliance/soa?client_id=7"],
    ["/compliance/controls/42?client_id=7", { method: "PUT", body: '{"maturity_level":3}' }],
  ]);
  await assert.rejects(api.getComplianceSoa(8), /declaración completa/);
  await assert.rejects(api.getComplianceSoa(9), /declaración completa/);
});

const buttons = load("components/ui/button.tsx");
const fixtures = {
  "@/components/ui/button": buttons,
  "@/components/ui/empty-state": load("components/ui/empty-state.tsx", {
    "./button": buttons, "./icon-container": load("components/ui/icon-container.tsx"),
  }),
  "@/lib/alerts": {},
  "@/lib/api/compliance": {},
  "@/lib/api/clients": {},
  "@/lib/session-expired": {},
  "@/lib/query-keys": { QK: { myAccess: () => ["access"], clients: () => ["clients"] } },
  "./controls": controls,
  "./compliance.module.css": {},
  "@tanstack/react-query": { useMutation: () => ({ isPending: false }), useQueryClient: () => ({}) },
};
const { Declaration } = load(folder + "declaration.tsx", {
  ...fixtures, "./control-editor": load(folder + "control-editor.tsx", fixtures),
});

function render(props = {}) {
  return renderToStaticMarkup(React.createElement(Declaration, { summary, ...props }));
}

test("El resumen respeta el porcentaje del servidor y distingue cero aplicables de cero implementados", () => {
  const html = render();
  assert.match(html, /50 %/);
  assert.match(html, /Proveedor externo/);
  assert.doesNotMatch(html, /Editar A\.5/);
  const none = render({ summary: {
    ...summary, total_controls: 1, applicable_controls: 0, implemented_controls: 0,
    compliance_percentage: 0, controls: [excluded],
  } });
  assert.match(none, /Sin controles aplicables/);
  assert.doesNotMatch(none, /<progress|0 %/);
});

test("Una edición en línea bloquea filtros y demás filas, exige la justificación al excluir y permite cancelar", () => {
  const html = render({ editing: excluded, canEdit: true });
  assert.match(html, /<fieldset[^>]*disabled/);
  assert.match(html, /<button[^>]*disabled[^>]*aria-label="Editar A\.5\.10"/);
  assert.match(html, /<textarea(?=[^>]*required)(?=[^>]*name="justification")/);
  assert.match(html, /Cancelar/);
  assert.match(html, /Guardar cambios/);
});

test("Sin acceso de equipo no se consulta ni se reutiliza la cartera. Solo administradores con escritura pueden editar", () => {
  for (const [role, level, expected] of [
    ["client", "write", null], ["partner", "read", null], ["admin", "none", null],
    ["collaborator", "write", false], ["admin", "read", false],
    ["admin", "write", true], ["super_admin", "write", true],
  ]) {
    const calls = [];
    const { default: Page } = load(folder + "page.tsx", {
      ...fixtures,
      "./declaration": { Declaration },
      "@/lib/auth": { getStoredUser: () => ({ role }), isAdminRole: r => ["admin", "super_admin"].includes(r) },
      "@/lib/hooks/use-mi-acceso": { useMiAcceso: () => ({
        cargado: true, nivelDeRuta: path => path === "/dashboard/compliance" ? level : undefined,
      }) },
      "@tanstack/react-query": {
        useIsFetching: () => 0,
        useQueryClient: () => ({}),
        useQuery: ({ queryKey }) => {
          calls.push(queryKey);
          return { isSuccess: true, data: [{ id: 7, company_name: "Empresa de prueba" }] };
        },
      },
    });
    const html = renderToStaticMarkup(React.createElement(Page));
    assert.deepEqual(calls, expected === null ? [] : [["clients"]]);
    assert.equal(html.includes("Empresa de prueba"), expected !== null);
    assert.equal(html.includes("Solo lectura"), expected === false);
  }
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const source = readFileSync(new URL("../src/components/commercial/access.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  fileName: "access.tsx", compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  },
});

function setup(queries = {}) {
  const fixtures = {
    "next/navigation": { usePathname: () => "/dashboard/clients/42" },
    "next/link": ({ children }) => children,
    "@/components/dashboard/aviso-solo-lectura": {}, "@/lib/api": {},
    "@tanstack/react-query": { useQuery: ({ queryKey }) => queries[queryKey] ?? {} },
    "@/lib/query-keys": { QK: { me: () => "me", navMe: () => "nav", myAccess: () => "permissions" } },
  };
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(id => fixtures[id] ?? require(id), exports);
  return exports;
}

const { commercialScope, commercialRoute } = setup();
const staff = ["/dashboard/clients", "/dashboard/ideas", "/dashboard/soluciones", "/dashboard/work-requests"];
const menus = { role: "admin", staff, blocked: [] };
const permissions = { role: "admin", modules: { clients: "read", ideas: "write", solutions: "write",
  quotes: "none", leads: "write" }, capabilities: [] };

test("El detalle de cotización comparte permisos de la bandeja, sin coincidencias parciales", () => {
  for (const [slug, code] of [["clients/8", "clients"], ["soluciones", "solutions"], ["ideas", "ideas"],
    ["services", "services"], ["quotes/2", "quotes"], ["work-requests", "quotes"],
    ["leads", "leads"], ["clients-other", null], ["", null]]) {
    assert.equal(commercialRoute(`/dashboard/${slug}`), code);
  }
  assert.equal(commercialRoute("/portal/clients"), null);
});

test("Los permisos efectivos se intersectan con los menús visibles", () => {
  const scope = commercialScope({ role: "admin" }, menus, permissions);
  assert.equal(scope.canWrite("clients"), false);
  assert.equal(scope.canRead("clients"), true);
  assert.equal(scope.canWrite("solutions"), true);
  assert.equal(scope.canRead("quotes"), false);
  assert.equal(scope.canRead("leads"), false);
  assert.equal(scope.has("reports.export"), false);
  assert.equal(commercialScope({ role: "admin" }, { ...menus, blocked: [staff[1]] }, permissions).canRead("ideas"), false);
});

test("Solo administración puede editar Clientes incluso si los niveles llegan inconsistentes", () => {
  for (const role of ["super_admin", "admin", "collaborator", "client", "partner"]) {
    const scope = commercialScope({ role }, { ...menus, role },
      { role, modules: { clients: "write", ideas: "write" }, capabilities: [] });
    assert.equal(scope.canRead("ideas"), ["super_admin", "admin"].includes(role));
    assert.equal(scope.canRead("clients"), ["super_admin", "admin", "collaborator"].includes(role));
    assert.equal(scope.canWrite("clients"), ["super_admin", "admin"].includes(role));
  }
});

test("No se monta una página comercial si faltan permisos, fallan o son de otra sesión", () => {
  const current = { me: { data: { role: "admin" } }, nav: { data: menus }, permissions: { data: permissions } };
  let mounted = 0;
  function Page() { mounted++; return "Contenido privado"; }
  for (const changes of [{ me: {} }, { nav: {} }, { permissions: {} },
    { permissions: { data: permissions, isError: true } },
    { nav: { data: { ...menus, role: "super_admin" } } },
    { permissions: { data: { ...permissions, role: "collaborator" } } }]) {
    const { CommercialGuard } = setup({ ...current, ...changes });
    const html = renderToStaticMarkup(React.createElement(CommercialGuard, null, React.createElement(Page)));
    assert.doesNotMatch(html, /Contenido privado/);
  }
  assert.equal(mounted, 0);
});

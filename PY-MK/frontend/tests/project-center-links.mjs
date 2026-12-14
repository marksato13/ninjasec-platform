import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const file = "../src/app/(admin)/dashboard/projects/[projectId]/page.tsx";
const { outputText } = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
  fileName: file,
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
const load = compileFunction(outputText, ["exports", "require"]);
const center = "/dashboard/projects/47/centro";

function render(role, access, manage, error = null) {
  const project = { id: 47, name: "Migración", status: "active", can_manage_team: manage };
  const fixtures = {
    "next/link": "a",
    "next/navigation": { useParams: () => ({ projectId: "47" }), useSearchParams: () => new URLSearchParams() },
    "@/lib/auth": { getStoredUser: () => ({ role }), isAdminRole: (value) => ["super_admin", "admin"].includes(value) },
    "@/lib/hooks/use-mi-acceso": { useMiAcceso: () => ({ nivelDeRuta: () => access }) },
    "@/lib/query-keys": { QK: new Proxy({}, { get: (_, key) => () => key }) },
    "@tanstack/react-query": {
      useQueryClient: () => ({}),
      useQuery: ({ queryKey }) => queryKey === "project" ? { data: project, error } : { data: [] },
    },
    "@/lib/labels": { getProjectStatusLabel: () => "Activo" },
    "@/lib/role-utils": { getStatusBadgeClass: () => "badge-active" },
  };
  const panels = new Proxy({}, { get: () => () => null });
  const exports = {};
  load(exports, (name) => fixtures[name] ?? (name.startsWith("@/") ? panels : require(name)));
  return renderToStaticMarkup(React.createElement(exports.default));
}

test("la administración que gestiona el proyecto tiene accesos directos a Alianzas e Inbox", () => {
  for (const role of ["admin", "super_admin"]) {
    const html = render(role, "write", true);
    assert.match(html, /<nav aria-label="Accesos del proyecto"/);
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href), [
      center, center + "?seccion=alianzas", center + "?seccion=inbox", "/dashboard/projects",
    ]);
    assert.match(html, /<svg[^>]+aria-hidden="true"[^>]*>.*?<\/svg> Alianzas<\/a>/);
    assert.match(html, /<svg[^>]+aria-hidden="true"[^>]*>.*?<\/svg> Inbox<\/a>/);
  }
});

test("un colaborador, un administrador de otra línea o en lectura solo acceden al Inbox desde los atajos", () => {
  for (const [role, access, manage] of [["collaborator", "write", false], ["admin", "write", false], ["admin", "read", true]]) {
    const html = render(role, access, manage);
    assert.ok(html.includes(center + "?seccion=inbox"));
    assert.doesNotMatch(html, /alianzas/i);
  }
});

test("sin acceso al detalle, con permisos pendientes o con un rol externo se ocultan ambos atajos", () => {
  for (const role of ["client", "partner"]) assert.doesNotMatch(render(role, "write", true), /\?seccion=/);
  for (const access of [undefined, "none"]) assert.doesNotMatch(render("admin", access, true), /\?seccion=/);
  const restricted = render("admin", "write", true, new Error("Proyecto no encontrado"));
  assert.match(restricted, /Proyecto no encontrado/);
  assert.doesNotMatch(restricted, /\/centro/);
});

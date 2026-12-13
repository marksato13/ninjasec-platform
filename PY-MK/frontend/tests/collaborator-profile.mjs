import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

function load(file, fixtures = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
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

const { CollaboratorProfileDialog } = load("../src/components/directorio/collaborator-profile.tsx", {
  "@/components/formacion/utils": load("../src/components/formacion/utils.ts"),
  "@/components/ui/modal": load("../src/components/ui/modal.tsx"),
  "./directorio.module.css": {},
});

const profile = { id: 8, user_id: 27, approved_skills: [] };
function dialog(props = {}) {
  return renderToStaticMarkup(React.createElement(CollaboratorProfileDialog, {
    name: "Alex Ruiz", profile, availability: "Disponible", certificates: [],
    skills: [], certificationStatus: "success", onClose() {}, ...props,
  }));
}

test("la ficha es de lectura y distingue las habilidades aprobadas de las declaradas", () => {
  const html = dialog({
    profile: { ...profile, position_title: "Analista", area: "Redes", seniority: "Senior",
      bio: "Reviso <pilotos>.", approved_skills: ["Python", "Linux"] },
    skills: ["python", "SQL", "Docker", "Git", "Ansible", "Docker"],
  });
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby=/);
  for (const value of ["Alex Ruiz", "Analista", "Redes", "Senior", "Disponible", "Reviso &lt;pilotos&gt;.",
    "Python", "Linux", "SQL", "Docker", "Git", "Ansible"]) assert.ok(html.includes(value), value);
  assert.equal(html.match(/Aprobada/g).length, 2);
  assert.equal(html.match(/python|docker/gi).length, 2);
  assert.equal(html.match(/<button/g).length, 1);
  assert.match(html, /aria-label="Cerrar"/);
  assert.doesNotMatch(html, /<form|<input|Editar|Eliminar/);
});

test("muestra todas las certificaciones, con vigencia y sin datos privados", () => {
  const certificates = ["expired", "rejected", "pending", "approved", "approved"].map((state, index) => ({
    id: index + 1, user_id: 27, name: "Certificación técnica sin recortes " + index,
    effective_status: state, is_expired: state === "expired", issuer: "Instituto técnico",
    issued_at: "2025-03-01", expires_at: index === 0 ? "2026-07-14" : null,
    days_until_expiry: index === 4 ? 14 : null,
    credential_id: "privado", rejection_reason: "privado", file_name: "privado", url: "https://privado.invalid",
  }));
  const html = dialog({ certificates });
  for (const item of certificates) assert.ok(html.includes(item.name));
  for (const text of ["Instituto técnico", "Emitida el 01/03/2025", "Venció el 14/07/2026",
    "Vencida", "Rechazada", "En validación", "Validada", "Vence en 14 d"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /privado|<a\b/);
});

test("la ficha sin datos distingue el vacío de carga y error", () => {
  const empty = dialog();
  for (const text of ["Sin cargo", "Sin asignar", "Sin indicar", "Sin habilidades registradas",
    "Sin certificaciones visibles"]) assert.ok(empty.includes(text), text);
  for (const [certificationStatus, label] of [["pending", "Cargando certificaciones"], ["error", "No se pudieron cargar"]]) {
    const html = dialog({ certificationStatus });
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /Sin certificaciones visibles/);
  }
});

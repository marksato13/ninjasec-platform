import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");
const postcss = require("postcss");
const { Server } = require("lucide-react");

function source(file) {
  return readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
}

// Render de los componentes reales sin arrancar Next ni hacer peticiones.
function load(file, fixtures = {}) {
  const { outputText } = ts.transpileModule(source(file), {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])((name) => fixtures[name] ?? require(name), exports);
  return exports;
}

const shared = {
  "@/lib/role-utils": load("lib/role-utils.ts"),
  "@/lib/media": load("lib/media.ts"),
  "@/lib/alerts": {},
  "@/lib/dashboard-filters": load("lib/dashboard-filters.ts", { "@/lib/modo": {}, "@/lib/lineas": {} }),
  "./icon-container": load("components/ui/icon-container.tsx"),
  "./button": load("components/ui/button.tsx"),
  "./date-label": load("components/ui/date-label.tsx"),
  "./dropdown-menu": load("components/ui/dropdown-menu.tsx"),
  "./modal": load("components/ui/modal.tsx"),
  "./skeleton": load("components/ui/skeleton.tsx"),
};
shared["./avatar"] = load("components/ui/avatar.tsx", shared);

const { Avatar } = shared["./avatar"];
const { Button } = shared["./button"];
const { Modal } = shared["./modal"];
const { UserCard } = load("components/ui/user-card.tsx", shared);
const { ServiceCard } = load("components/ui/service-card.tsx", shared);
const { ReportCard } = load("components/ui/report-card.tsx", shared);
const { Pagination } = load("components/ui/pagination.tsx", shared);

function render(component, props, children) {
  return renderToStaticMarkup(React.createElement(component, props, children));
}

test("Avatar limita las iniciales a dos y admite fotografía", () => {
  assert.match(render(Avatar, { name: "Rosa María Ruiz" }), />RM<\/span>/);
  const html = render(Avatar, { name: "Rosa María", photo: "/perfil.png", size: "lg" });
  assert.match(html, /data-size="lg"/);
  assert.match(html, /<img[^>]*src="\/perfil.png"/);
});

test("Button conserva su texto y bloquea envíos al cargar", () => {
  const html = render(Button, { loading: true, type: "submit" }, "Guardar");
  assert.match(html, /disabled=""/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /Guardar/);
});

test("UserCard diferencia una cuenta sin accesos de una fecha disponible", () => {
  const user = { is_active: true, full_name: "Ana Ruiz", role_code: "client", email: "ana@example.test" };
  const html = render(UserCard, { user });
  assert.match(html, /Sin accesos registrados/);
  assert.match(html, /Activo/);
  assert.match(html, /data-size="lg"/);
  const withDate = render(UserCard, { user: { ...user, last_login_at: "2026-04-03T02:00:00Z" } });
  assert.match(withDate, /02\/04\/2026/);
  assert.doesNotMatch(withDate, /Sin accesos registrados/);
});

test("ServiceCard no duplica descripciones ni ofrece administrar sin permiso", () => {
  const service = { title: "Diagnóstico", summary: "Descripción", description: "Descripción" };
  const html = render(ServiceCard, { service });
  assert.equal(html.match(/Descripción/g).length, 1);
  assert.match(html, /Precio a consultar/);
  assert.match(html, /Ver detalles/);
  assert.doesNotMatch(html, /Eliminar/);
  assert.match(render(ServiceCard, { service, onDelete() {} }), /Eliminar/);
});

test("ReportCard distingue cero, información no disponible, error y carga", () => {
  const values = {
    icon: Server,
    title: "Inventario",
    meta: [{ label: "Total", value: 0 }, { label: "Activos", value: "—" }],
  };
  const ready = render(ReportCard, { ...values, status: "success", onXlsx() {} });
  assert.match(ready, /<dd>0<\/dd>/);
  assert.match(ready, /<dd>—<\/dd>/);
  assert.match(ready, /Exportar a Excel/);
  assert.doesNotMatch(ready, /Descargar PDF/);
  const pending = render(ReportCard, { ...values, status: "pending" });
  assert.match(pending, /Cargando Inventario/);
  assert.doesNotMatch(pending, /<dd>/);
  const error = render(ReportCard, { ...values, status: "error" });
  assert.match(error, /No se pudieron cargar/);
  assert.doesNotMatch(error, /<dd>/);
});

test("ReportCard indica la última generación en Lima y distingue un historial vacío", () => {
  const props = { icon: Server, title: "Inventario", status: "success" };
  const lastExportAt = "2026-12-01T02:30:00Z";
  const html = render(ReportCard, { ...props, lastExportAt });
  assert.match(html, /Última generación/);
  assert.match(html, /<time dateTime="2026-12-01T02:30:00\.000Z">30\/11\/2/);
  for (const value of ["2026-12-01T02:30:00", "2026-11-30T21:30:00-05:00"]) {
    assert.equal(render(ReportCard, { ...props, lastExportAt: value }), html);
  }
  assert.match(render(ReportCard, { ...props, lastExportAt: null }), /Sin exportaciones registradas/);
  assert.doesNotMatch(render(ReportCard, props), /Sin exportaciones registradas/);
  assert.doesNotMatch(render(ReportCard, { ...props, lastExportAt: "inválida" }), /Invalid Date|<time/);
});

test("Pagination oculta el control innecesario y respeta los límites", () => {
  assert.equal(render(Pagination, { total: 12, page: 1, pageSize: 12 }), "");
  const last = render(Pagination, { total: 13, page: 2, pageSize: 12 });
  assert.match(last, /13–13 de 13/);
  assert.match(last, /<button(?=[^>]+aria-label="Página siguiente")(?=[^>]+disabled="")/);
});

test("Modal expone rol de diálogo, título y cierre con nombre", () => {
  const props = { title: "Nueva solución", size: "simple", onClose() {} };
  assert.equal(render(Modal, { ...props, isOpen: false }), "");
  const html = render(Modal, { ...props, isOpen: true });
  assert.match(html, /data-size="simple"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /aria-labelledby=.*Nueva solución/);
  assert.match(html, /aria-label="Cerrar"/);
});

test("PostCSS procesa el sistema de diseño y sus módulos", () => {
  for (const file of [
    "app/globals.css",
    "components/portal/portal.module.css",
    "components/directorio/directorio.module.css",
    "components/dashboard/inicio/inicio.module.css",
    "components/dashboard/inicio/vista-linea.module.css",
    "components/dashboard/selector-modo.module.css",
  ]) {
    assert.ok(postcss.parse(source(file)).nodes.length > 0, file);
  }
});

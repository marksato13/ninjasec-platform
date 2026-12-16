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
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])((name) => fixtures[name] ?? require(name), exports);
  return exports;
}

const roles = load("lib/role-utils.ts");
const media = load("lib/media.ts");
const avatar = load("components/ui/avatar.tsx", { "@/lib/role-utils": roles, "@/lib/media": media });
const date = load("components/ui/date-label.tsx");
const cards = load("components/ui/user-card.tsx", { "./avatar": avatar, "./date-label": date, "@/lib/role-utils": roles });
const toggle = load("components/ui/view-mode-toggle.tsx");
const data = [
  ["super_admin", "Fabi Díaz"], ["admin", "Bruno Ramos"], ["client", "Ana Sol"],
  ["collaborator", "Nina Ruiz"], ["partner", "Inés López"], ["partner", "Eva Soto"],
].map(([role_code, full_name], i) => ({
  id: i + 1, role_code, full_name, email: `cuenta${i + 1}@example.test`, is_active: i !== 5,
}));

// El formulario y la consulta se aíslan en memoria. Se ejecutan los controles de la página.
function directory(role = "admin") {
  const state = [], updates = [];
  let cursor = 0;
  const Page = load("app/(admin)/dashboard/users/page.tsx", {
    react: {
      useMemo: fn => fn(),
      useState(initial) {
        const i = cursor++;
        if (!(i in state)) state[i] = initial;
        return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }];
      },
    },
    "react-hook-form": {
      useForm: () => ({ reset() {}, handleSubmit: fn => fn, register: () => ({}), formState: { errors: {} } }),
      useWatch: () => null,
    },
    "@hookform/resolvers/zod": { zodResolver: () => null },
    "@tanstack/react-query": { useQueryClient: () => ({ setQueryData() {} }), useQuery: () => ({ data }) },
    "@/lib/api": { updateUser: async (id, body) => {
      updates.push({ id, body });
      return { ...data.find(user => user.id === id), ...body };
    } },
    "@/lib/alerts": { notifySuccess() {} }, "@/lib/validation": {}, "@/lib/constants": { JOB_TITLE_OPTIONS: [] },
    "@/lib/auth": { getStoredUser: () => ({ role }) },
    "@/lib/query-keys": { QK: { users: () => ["users"] } },
    "@/lib/hooks/use-bulk-selection": { useBulkSelection: () => ({ isSelected: () => false }) },
    "@/lib/role-utils": roles,
    "@/components/forms/user-form": { UserForm: () => null },
    "@/components/usuarios/backup-codes": { BackupCodes: () => null },
    "@/components/usuarios/enlace-clave": { EnlaceClave: () => null },
    "@/components/ui/user-card": cards,
    "@/components/ui/view-mode-toggle": toggle,
    "@/components/ui/avatar": avatar,
    "@/components/ui/date-label": date,
    "@/components/ui/button": load("components/ui/button.tsx"),
    "@/components/ui/modal": load("components/ui/modal.tsx"),
    "@/components/ui/bulk-action-bar": { BulkActionBar: () => null },
    "@/components/ui/dropdown-menu": { DropdownMenu: () => null },
    "@/components/ui/empty-state": { EmptyState: ({ title }) => title },
    "@/components/ui/pagination": { Pagination: () => null },
    "@/components/ui/skeleton": { Skeleton: () => null },
  }).default;
  function tree() { cursor = 0; return Page(); }
  function find(node, match) {
    if (!React.isValidElement(node)) return;
    if (match(node)) return node.props;
    for (const child of React.Children.toArray(node.props.children)) {
      const found = find(child, match);
      if (found) return found;
    }
  }
  return {
    updates,
    roleValue: () => find(tree(), n => n.props["aria-label"] === "Cambiar rol").value,
    submit: values => find(tree(), n => n.type === "form").onSubmit(values),
    html: () => renderToStaticMarkup(tree()),
    change: (label, value) => find(tree(), n => n.props["aria-label"] === label).onChange({ target: { value } }),
    mode: value => find(tree(), n => n.type === toggle.ViewModeToggle).onChange(value),
    click: text => find(tree(), n => n.props.onClick && React.Children.toArray(n.props.children)[0] === text).onClick(),
  };
}

function expectAccounts(html, ids) {
  const emails = html.match(/cuenta\d+@example\.test/g) ?? [];
  assert.deepEqual(emails.sort(), ids.map(id => `cuenta${id}@example.test`).sort());
}

const all = data.map(user => user.id);
const search = "Buscar por nombre, email o rol";

test("Cada aliado aparece una vez bajo Aliados y una vez en la tabla de Usuarios", () => {
  for (const role of ["admin", "super_admin"]) {
    const view = directory(role);
    const html = view.html();
    expectAccounts(html, all);
    const groups = html.match(/<h3[^>]*>Aliados<\/h3>[\s\S]*?<\/section>/g) ?? [];
    assert.equal(groups.length, 1);
    expectAccounts(groups[0], [5, 6]);
    assert.match(groups[0], /<span[^>]*>2<\/span>/);
    view.mode("table");
    const table = view.html();
    expectAccounts(table, all);
    assert.equal(table.match(/data-label="Rol">Aliado<\/td>/g)?.length, 2);
  }
});

test("La píldora Aliado y el selector comparten conteo, selección y filtros por estado y texto", () => {
  const view = directory();
  assert.match(view.html(), />Aliado\s*<strong[^>]*>2<\/strong>/);
  view.click("Aliado");
  assert.match(view.html(), /<option value="partner" selected="">Aliado<\/option>/);
  expectAccounts(view.html(), [5, 6]);
  view.click("Aliado");
  expectAccounts(view.html(), all);
  view.change("Todos los roles", "partner");
  view.change("Todos los estados", "inactive");
  view.change(search, "Soto");
  const cards = view.html();
  assert.match(cards, /aria-pressed="true"[^>]*>Aliado\s*<strong[^>]*>2<\/strong>/);
  expectAccounts(cards, [6]);
  view.mode("table");
  expectAccounts(view.html(), [6]);
  view.change(search, "Inés");
  assert.match(view.html(), /Sin coincidencias/);
  view.click("Limpiar filtros");
  expectAccounts(view.html(), all);
  view.mode("cards");
  expectAccounts(view.html(), all);
});

test("Se busca por etiqueta singular, plural, código, nombre o correo en ambas vistas", () => {
  const view = directory();
  for (const mode of ["cards", "table"]) {
    view.mode(mode);
    for (const term of [" Aliado ", "ALIADOS", "partner"]) {
      view.change(search, term);
      expectAccounts(view.html(), [5, 6]);
    }
    view.change(search, "López");
    expectAccounts(view.html(), [5]);
    view.change(search, "cuenta6@");
    expectAccounts(view.html(), [6]);
  }
});

test("El filtro de aliados no amplía el cambio de rol de administradores ni superadministradores", () => {
  for (const role of ["admin", "super_admin"]) {
    const view = directory(role);
    view.change("Todos los roles", "client");
    view.click("Editar");
    const html = view.html();
    assert.match(html, /Editar usuario/);
    const selector = html.match(/<select aria-label="Cambiar rol"[^>]*>(.*?)<\/select>/s)?.[1];
    if (role === "admin") assert.equal(selector, undefined);
    else assert.deepEqual([...selector.matchAll(/value="([^"]+)"/g)].map(m => m[1]).sort(),
      ["admin", "client", "collaborator", "super_admin"]);
  }
});

test("Editar un aliado deja Cambiar rol vacío y omite el rol en la actualización", async () => {
  const view = directory("super_admin");
  view.change("Todos los roles", "partner");
  view.change(search, "Inés");
  view.click("Editar");
  assert.equal(view.roleValue(), "");
  await view.submit({ fullName: "Inés López", jobTitle: "Otro", customJobTitle: "Diseño", isActive: true });
  assert.deepEqual(view.updates, [{ id: 5, body: { full_name: "Inés López", job_title: "Diseño", is_active: true } }]);
});

test("Un rol editable se envía únicamente cuando el superadministrador elige uno diferente", async () => {
  for (const change of [false, true]) {
    const view = directory("super_admin");
    view.change("Todos los roles", "client");
    view.click("Editar");
    assert.equal(view.roleValue(), "client");
    if (change) view.change("Cambiar rol", "admin");
    await view.submit({ fullName: "Ana Sol", jobTitle: "", isActive: true });
    assert.equal(view.updates.length, 1);
    assert.equal(view.updates[0].id, 3);
    if (change) assert.equal(view.updates[0].body.role_code, "admin");
    else assert.equal(Object.hasOwn(view.updates[0].body, "role_code"), false);
  }
});

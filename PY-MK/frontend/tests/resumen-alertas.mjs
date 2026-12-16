import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const runtime = require("react/jsx-runtime");
const ts = require("typescript");

function load(file, fixtures, browser) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports", "navigator"])(name => fixtures[name] ?? require(name), exports, browser);
  return exports;
}

const base = {
  "@/lib/api": {},
  "@/lib/capsulas": { rutaDisponible: () => true },
  "@/lib/hooks/use-pending-approvals": { TRAINING_PATH: "/dashboard/formacion" },
  "@/lib/query-keys": { QK: { alerts: () => ["alerts"], misLineas: () => ["misLineas"] } },
  "next/link": () => null,
  "./dashboard-widgets": { ListRow: ({ title }) => title },
};
base["@/lib/modo"] = load("lib/modo.ts", base);
base["@/lib/lineas"] = load("lib/lineas.ts", base);
base["@/lib/dashboard-filters"] = load("lib/dashboard-filters.ts", base);
base["./inicio/gestion"] = load("components/dashboard/inicio/gestion.ts", base);

const device = {
  type: "critical_device_offline", entity_type: "device", entity_id: 741,
  severity: "critical", message: "equipo-privado.example.test", line_id: null,
};
const finding = { ...device, type: "critical_finding_open", entity_type: "review_finding", message: "ana@example.test" };
const license = { ...device, type: "license_expired", entity_type: "integration", message: "Consola reservada" };

// Solo el navegador y las respuestas se simulan. La campana usa los filtros y controles reales.
function bell(alerts, options = {}) {
  const state = [], calls = [], copied = [], buttons = [];
  let cursor;
  const browser = { clipboard: { writeText: async text => { copied.push(text); } } };
  const { NotificationCenter } = load("components/dashboard/alerts-widget.tsx", {
    ...base,
    "@/lib/modo": { useModo: () => options.mode ?? "todo" },
    "@/lib/hooks/use-alerts-socket": { useAlertsSocket: () => options.socket ?? "push" },
    "./inicio/use-work-access": { useWorkAccess: () => ({
      access: { canRead: code => code !== options.blocked }, error: options.error === "access",
    }) },
    "@tanstack/react-query": {
      useQueryClient: () => ({}),
      useQuery({ queryKey: [key], enabled }) {
        if (enabled) calls.push(key);
        return {
          data: key === "alerts" ? alerts : [{ id: 1, family: "dev" }, { id: 2, family: "sec" }],
          isError: options.error === key, isSuccess: options.error !== key && !options.loading,
          isFetchedAfterMount: !options.cached, isPaused: options.paused,
        };
      },
    },
    react: { ...React, useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], value => { state[index] = typeof value === "function" ? value(state[index]) : value; }];
    } },
    "react/jsx-runtime": { ...runtime, jsxs(type, props, key) {
      if (type === "button") buttons.push(props);
      return runtime.jsxs(type, props, key);
    } },
  }, browser);
  function render() {
    cursor = buttons.length = calls.length = 0;
    return renderToStaticMarkup(React.createElement(NotificationCenter));
  }
  render();
  buttons.find(button => button["aria-label"]?.startsWith("Notificaciones")).onClick();
  return {
    render, calls, browser, copied,
    copy: label => buttons.find(button => button.children.join("") === "Copiar " + label).onClick(),
  };
}

test("El borrador cuenta antes del corte de seis, distingue entidades y excluye mensajes y datos personales", async () => {
  const devices = Array.from({ length: 6 }, (_, i) => ({ ...device, entity_id: device.entity_id + i }));
  const view = bell([...devices, device, finding, license, { ...finding, entity_id: 900, severity: "warning" }]);
  const html = view.render();
  assert.match(html, /Ver las 9 notificaciones/);
  assert.equal(html.match(/equipo-privado/g).length, 6);
  const draft = html.match(/<details[\s\S]*?<\/details>/)[0];
  assert.match(draft, /8 alertas críticas activas/);
  assert.doesNotMatch(draft, /example.test|741|reservada|mailto:|href=/);
  assert.deepEqual(view.calls, []);
  assert.deepEqual(view.copied, []);
  await view.copy("asunto");
  assert.match(view.render(), /Asunto copiado/);
  await view.copy("cuerpo");
  assert.deepEqual(view.copied, [
    "Ninja Tech · 8 alertas críticas activas",
    "Alertas críticas de la vista actual\n\n• 1 licencia vencida\n• 1 hallazgo crítico abierto\n• 6 dispositivos críticos sin conexión\n\nRevisa la campana de Ninja Tech para ver los detalles.",
  ]);
});

test("La línea, los permisos, los cambios del servidor y los errores gobiernan cada lectura", () => {
  const alerts = [{ ...device, line_id: 1 }, { ...license, line_id: 2 }, { ...finding, line_id: 99 }];
  const view = bell(alerts, { mode: "sec" });
  const html = view.render();
  assert.match(html, /1 alerta crítica activa/);
  assert.match(html, /1 licencia vencida/);
  assert.doesNotMatch(html, /example.test/);
  assert.deepEqual(view.calls, ["misLineas"]);
  alerts.length = 0;
  assert.doesNotMatch(view.render(), /Prepara|licencia vencida/);
  for (const options of [
    { blocked: "devices" }, { error: "access" }, { error: "alerts" }, { loading: true },
    { mode: "dev", error: "misLineas" }, { socket: "paused" },
    { socket: "fallback", cached: true }, { socket: "fallback", paused: true },
  ]) {
    assert.doesNotMatch(bell([{ ...device, line_id: 1 }], options).render(), /Preparar correo|Copiar asunto/);
  }
  assert.match(bell([device], { socket: "fallback" }).render(), /Preparar correo/);
});

test("Una advertencia, un tipo desconocido o una entidad incoherente no generan un borrador", () => {
  const invalid = [{ severity: "warning" }, { type: "unknown" }, { entity_type: "integration" },
    { entity_id: 0 }, { line_id: -1 }].map(change => ({ ...device, ...change }));
  assert.doesNotMatch(bell(invalid).render(), /Preparar correo|Copiar cuerpo/);
});

test("Si falla el portapapeles, el texto sigue seleccionable y se permite reintentar", async () => {
  const view = bell([device]);
  const clipboard = view.browser.clipboard;
  view.browser.clipboard = undefined;
  view.render();
  await view.copy("cuerpo");
  const html = view.render();
  assert.match(html, /Selecciona el texto y cópialo manualmente/);
  assert.match(html, /1 dispositivo crítico sin conexión/);
  assert.doesNotMatch(html, /Cuerpo copiado/);
  view.browser.clipboard = clipboard;
  await view.copy("cuerpo");
  assert.match(view.render(), /Cuerpo copiado/);
  assert.equal(view.copied.length, 1);
});

test("Una garantía vencida y una desconexión del mismo equipo solo aportan una alerta crítica", async () => {
  const warranty = { ...device, type: "warranty_expired", severity: "warning", message: "Garantía de Equipo 741" };
  const view = bell([warranty, device, { ...device }]);
  const html = view.render();
  assert.match(html, /2 activas/);
  assert.match(html, /Garantía de Equipo 741/);
  assert.equal(html.match(/equipo-privado/g)?.length, 1);
  await view.copy("asunto");
  await view.copy("cuerpo");
  assert.equal(view.copied[0], "Ninja Tech · 1 alerta crítica activa");
  assert.match(view.copied[1], /1 dispositivo crítico sin conexión/);
  assert.doesNotMatch(view.copied.join(" "), /741|Garantía|equipo-privado/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

function load(file, fixtures = {}) {
  const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(name => fixtures[name] ?? require(name), exports);
  return exports;
}

const { QK } = load("lib/query-keys.ts", { "@/lib/auth": {} });
const renewal = load("components/devices/renewal.ts");
const { safeNoticeUrl, renewalSummary } = renewal;
const item = {
  device_id: 17, hostname: "Equipo de prueba", brand: "Marca", model: "M1", catalog_id: 8,
  status: "upcoming", eol_date: "2027-06-30", notice_url: "https://avisos.example.test/modelo",
};
const report = {
  client_id: 9, client_name: "Cliente de prueba", as_of: "2026-12-31", horizon: "2027-06-30", items: [item],
};

test("el cliente HTTP envía el identificador elegido y rechaza una respuesta de otro cliente", async () => {
  const calls = [];
  const { getDeviceRenewal } = load("lib/api/device-renewal.ts", {
    "./client": { request: path => { calls.push(path); return report; } },
  });
  assert.equal(await getDeviceRenewal(9), report);
  await assert.rejects(getDeviceRenewal(15), /no corresponde/);
  assert.deepEqual(calls, ["/catalog/devices/renewal?client_id=9", "/catalog/devices/renewal?client_id=15"]);
});

test("un aviso debe tener una dirección web absoluta sin credenciales", () => {
  for (const url of [null, "", "javascript:alert(1)", "data:text/html,x", "//example.test", "https://",
    "http://ejemplo.test:0", "https://x.localhost", "https://127.1", "https://@ejemplo.test",
    "https://usuario@ejemplo.test", "https://localhost/a", "http://192.0.2.1", "https://[::1]",
    "https://aviso.example.test/\n#mal", "https:////ejemplo.test"]) assert.equal(safeNoticeUrl(url), null);
  for (const scheme of ["https", "http"]) {
    const url = scheme + "://avisos.example.test/fin?modelo=2";
    assert.equal(safeNoticeUrl(url).href, url);
  }
});

test("preserva el corte y el horizonte inclusivos de la API y cuenta los seis estados por separado", () => {
  const devices = [
    { ...item, device_id: 1, status: "unmatched" },
    { ...item, device_id: 2, status: "ambiguous" },
    { ...item, device_id: 3, status: "current", eol_date: "2027-07-01" },
    { ...item, device_id: 4, status: "expired", eol_date: report.as_of },
    { ...item, device_id: 5, status: "unverified", notice_url: null },
    item,
  ];
  const { rows, totals } = renewalSummary(devices);
  assert.deepEqual(rows.map(row => row.id), [4, 17, 3, 5, 2, 1]);
  assert.equal(rows[0].date, report.as_of);
  assert.equal(rows[1].date, report.horizon);
  assert.ok(rows.slice(3).every(row => row.date === null && row.notice === null));
  assert.equal(totals.length, 6);
  assert.ok(totals.every(total => total.count === 1));
});

const fixtures = {
  "@/components/ui/button": load("components/ui/button.tsx"),
  "@/components/ui/modal": load("components/ui/modal.tsx"),
  "@/components/ui/skeleton": load("components/ui/skeleton.tsx"),
  "@/lib/alerts": {},
  "@/lib/api/device-renewal": {},
  "@/lib/query-keys": { QK },
  "./renewal": renewal,
  "./renewal.module.css": {},
};

function render({ open = true, client = "9", viewerId = 12, devices = "read", catalog = "write",
  result = { data: report }, clientsStatus = "success" } = {}) {
  const keys = [];
  const { RenewalReport } = load("components/devices/renewal-report.tsx", {
    ...fixtures,
    react: { ...React, useState: initial => React.useState(initial === false ? open : initial) },
    "@/lib/hooks/use-mi-acceso": {
      useMiAcceso: () => ({
        cargado: true,
        nivelDeRuta: route => ({ "/dashboard/devices": devices, "/dashboard/catalog-devices": catalog })[route],
      }),
    },
    "@tanstack/react-query": { useQuery: ({ queryKey }) => { keys.push(queryKey); return result; } },
  });
  const html = renderToStaticMarkup(React.createElement(RenewalReport, {
    viewerId, clientsStatus, initialClientId: client, clients: [{ id: 9, company_name: "Cliente de prueba" }],
  }));
  return { html, keys };
}

test("el informe requiere acceso a Dispositivos y Catálogo, apertura y un cliente disponible", () => {
  for (const props of [{ devices: "none" }, { catalog: "none" }, { viewerId: 0 }]) {
    assert.deepEqual(render(props), { html: "", keys: [] });
  }
  for (const props of [{ open: false }, { client: "" }, { client: "38" }, { clientsStatus: "error" }]) {
    const { keys, html } = render(props);
    assert.deepEqual(keys, []);
    assert.doesNotMatch(html, /Guardar informe HTML/);
  }
  assert.deepEqual(render({ catalog: "read" }).keys, [QK.deviceRenewal(12, 9)]);
  assert.notDeepEqual(QK.deviceRenewal(12, 9), QK.deviceRenewal(18, 9));
  assert.notDeepEqual(QK.deviceRenewal(12, 9), QK.deviceRenewal(12, 4));
});

test("separa la carga, el error, el inventario vacío y los resultados de otro cliente", () => {
  assert.match(render({ result: { isPending: true } }).html, /Cargando informe/);
  for (const result of [{ isError: true, data: report }, { data: { ...report, client_id: 3 } }]) {
    const { html } = render({ result });
    assert.match(html, /Reintentar/);
    assert.doesNotMatch(html, /Guardar informe|Equipo de prueba|No hay equipos/);
  }
  assert.match(render({ result: { data: { ...report, items: [] } } }).html, /No hay equipos/);
});

test("el informe conserva las fechas, cita el aviso y escapa el contenido del inventario", () => {
  const malicious = {
    ...item, device_id: 99, notice_url: "javascript:alert(1)", hostname: "192.0.2.1",
    model: "<script>ejemplo</script>", ip_address: "192.0.2.2",
  };
  const { html } = render({ result: { data: { ...report, items: [item, malicious] } } });
  assert.match(html, /role="dialog"/);
  assert.match(html, /Guardar informe HTML/);
  assert.match(html, /31\/12\/2026/);
  assert.match(html, /30\/06\/2027/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /https:\/\/avisos.example.test\/modelo/);
  assert.match(html, /&lt;script&gt;ejemplo&lt;\/script&gt;/);
  assert.match(html, /Equipo #99/);
  assert.doesNotMatch(html, /192\.0\.2|javascript:|<script>/);
});

test("el informe muestra cómo se identificó cada modelo sin cambiar el estado ni añadir enlaces", () => {
  const items = [
    { ...item, device_id: 1, hostname: "Equipo A", link_source: "linked" },
    { ...item, device_id: 2, hostname: "Equipo B", link_source: "match", status: "unverified", notice_url: null },
    { ...item, device_id: 3, hostname: "Equipo C", link_source: null, status: "ambiguous", catalog_id: null },
    { ...item, device_id: 4, hostname: "Equipo D", link_source: "linked", status: "unmatched", catalog_id: null },
  ];
  const { html } = render({ result: { data: { ...report, items } } });
  const article = html.match(/<article\b[^>]*>[\s\S]*?<\/article>/)[0];
  const rows = article.match(/<tr>[\s\S]*?<\/tr>/g).slice(1);
  assert.match(rows[0], /Equipo A.*Vinculado al catálogo.*Próximos 6 meses/);
  assert.match(rows[1], /Equipo B.*Coincidencia por marca y modelo.*Sin fecha o aviso válido/);
  assert.match(rows[2], /Equipo C.*Modelo sin identificar.*Varios modelos posibles/);
  assert.match(rows[3], /Equipo D.*Modelo sin identificar.*Sin coincidencia/);
  assert.equal(article.match(/<a /g).length, 1);
});

test("si la API omite el método no se deduce un vínculo a partir del identificador de catálogo", () => {
  const { rows } = renewalSummary([item, { ...item, device_id: 18, link_source: null }]);
  for (const row of rows) {
    assert.equal(row.identification, "Método de identificación no informado");
    assert.equal(row.status, "upcoming");
  }
});

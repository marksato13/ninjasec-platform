import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module, { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
async function renderScenario(failed = [], role = 'client') {
  const values = {
    getMe: { role },
    getProjectDocs: [{ id: 1, project_id: 8, doc_type_id: 21, title: 'Documento conservado', status: 'active', preview_md: 'Resumen', file_url: '/archivo' }],
    getProjects: [{ id: 8, name: 'Proyecto visible' }],
    getDocTypes: [{ id: 21, name: 'Acta', is_active: true }],
  };
  const api = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, async () => {
    if (failed.includes(name)) throw new Error(`Fallo simulado: ${name}`);
    return value;
  }]));
  const queries = new Map();
  const results = new Map();
  const file = path.resolve(__dirname, '../src/app/(portal)/portal/documents/page.tsx');
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const loaded = new Module(file);
  loaded.filename = file;
  loaded.paths = Module._nodeModulePaths(__dirname);
  loaded.require = name => {
    if (name === '@/lib/api') return api;
    if (name === '@/lib/query-keys') return { QK: { projects: () => ['projects'], docTypes: () => ['doc-types'] } };
    if (name === '@tanstack/react-query') return {
      useQuery: query => {
        const key = JSON.stringify(query.queryKey);
        queries.set(key, query.queryFn);
        return results.get(key) || { isLoading: true };
      },
      useQueryClient: () => ({ invalidateQueries() {} }),
    };
    if (name.startsWith('@/')) return new Proxy({}, { get: () => () => null });
    return require(name);
  };
  loaded._compile(compiled, file);
  const render = () => renderToStaticMarkup(React.createElement(loaded.exports.default));
  render();
  await Promise.all([...queries].map(async ([key, fn]) => {
    try { results.set(key, { data: await fn(), isLoading: false, isError: false }); }
    catch (error) { results.set(key, { error, isLoading: false, isError: true }); }
  }));
  return render();
}

for (const failed of [['getProjects'], ['getDocTypes'], ['getProjects', 'getDocTypes']]) {
  test(`Conserva documentos con fallo de ${failed.join(' y ')}`, async () => {
    const html = await renderScenario(failed);
    assert.match(html, /Documento conservado/);
    assert.match(html, /Ver documento/);
    assert.match(html, /Descargar/);
    assert.match(html, /Los documentos siguen disponibles/);
    assert.doesNotMatch(html, /Aún no hay documentos/);
    assert.doesNotMatch(html, />Editar</);
    for (const [api, label] of [['getProjects', 'proyecto'], ['getDocTypes', 'tipo']]) {
      const select = html.match(new RegExp(`<select[^>]*aria-label="Filtrar por ${label}"[^>]*>`))[0];
      assert.equal(select.includes('disabled'), failed.includes(api));
    }
  });
}
for (const failure of ['getMe', 'getProjectDocs']) {
  test(`El fallo principal ${failure} no se presenta como vacío`, async () => {
    const html = await renderScenario([failure]);
    assert.match(html, new RegExp(`Fallo simulado: ${failure}`));
    assert.doesNotMatch(html, /Documento conservado|Aún no hay documentos/);
  });
}
test('Gestión habilitada con catálogos completos', async () => {
  const html = await renderScenario([], 'collaborator');
  assert.match(html, /Proyecto visible/);
  assert.match(html, /Acta/);
  assert.match(html, /<button[^>]*(?<!disabled="")>Editar<\/button>/);
  assert.doesNotMatch(html.match(/<button[^>]*>Editar<\/button>/)[0], /disabled/);
});
test('Gestión bloqueada sin catálogo para colaborador', async () => {
  const html = await renderScenario(['getDocTypes'], 'collaborator');
  assert.match(html.match(/<button[^>]*>Editar<\/button>/)[0], /disabled/);
  assert.match(html.match(/<button[^>]*>Nuevo documento<\/button>/)[0], /disabled/);
});

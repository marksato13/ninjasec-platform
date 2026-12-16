import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { QueryClient, MutationObserver, QueryObserver } = require("@tanstack/react-query");

function load(file, fixtures) {
  const { outputText } = ts.transpileModule(readFileSync(new URL("../src/" + file, import.meta.url), "utf8"), {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  compileFunction(outputText, ["exports", "require"])(exports, (name) => fixtures[name] ?? require(name));
  return exports;
}

const { QK } = load("lib/query-keys.ts", { "@/lib/auth": {} });
const projectKeys = (id) => [
  QK.projectRepositories(id), QK.repositoryAccess(id), QK.tracking(id), QK.trackingPhases(id),
];
const viewerKeys = (id) => [
  [...QK.trackingPhases(9), "github", id], QK.myGitHubTasks(id), QK.teamGitHubTasks(9, id),
];
const affected = [...projectKeys(9), ...viewerKeys(7)];
const unrelated = [
  ...projectKeys(10), ...viewerKeys(8), QK.teamGitHubTasks(10, 7),
  [...QK.trackingPhases(10), "github", 7], QK.repositoryStructures(),
];

function setup(mode, onRequest = () => {}) {
  const client = new QueryClient();
  for (const key of [...affected, ...unrelated]) client.setQueryData(key, "anterior");
  const viewer = { id: 7, role: "admin" };
  const repository = { id: 3, name: "Piloto", url: "https://github.com/ejemplo/nuevo" };
  const dialog = mode === "delete" ? null : { mode, repository };
  const requests = [];
  const request = (action) => (projectId) => {
    requests.push([action, projectId]);
    return onRequest(viewer);
  };
  let mutation;
  const { RepositoriosProyecto } = load("components/proyectos/repositorios.tsx", {
    "@/lib/query-keys": { QK },
    "@/lib/auth": { getStoredUser: () => viewer, isAdminRole: () => true },
    "@/lib/api": {
      createProjectRepository: request("create"), updateProjectRepository: request("edit"),
      deleteProjectRepository: request("delete"),
    },
    "@/lib/alerts": { notifySuccess() {}, notifyError() {} },
    "@/lib/labels": {}, "@/lib/marcas": {}, "@/components/ui/marca-icono": {},
    "@/components/ui/empty-state": { EmptyState: () => null },
    "@/components/ui/modal": { Modal: () => null },
    react: { useState: (value) => React.useState(value === null ? dialog : value) },
    "@tanstack/react-query": {
      useQueryClient: () => client,
      useQuery: () => ({ data: [] }),
      useMutation: (options) => {
        mutation = new MutationObserver(client, options);
        return mutation.getCurrentResult();
      },
    },
  });
  renderToStaticMarkup(React.createElement(RepositoriosProyecto, { projectId: 9 }));
  const stale = (key) => client.getQueryState(key).isInvalidated;
  return { client, requests, stale, save: () => mutation.mutate(mode === "delete" ? repository.id : undefined) };
}

for (const mode of ["create", "edit", "delete"]) {
  test(mode + " actualiza solo los repositorios, avance y tareas correspondientes", async () => {
    const { save, requests, stale } = setup(mode);
    await save();
    assert.deepEqual(requests, [[mode, 9]]);
    for (const key of affected) assert.equal(stale(key), true, String(key));
    for (const key of unrelated) assert.equal(stale(key), false, String(key));
  });
}

test("al renombrar el vínculo se refresca el avance abierto sin consultar paneles cerrados", async () => {
  const { client, save, stale } = setup("edit");
  const reads = [];
  const [progress, personal] = viewerKeys(7);
  for (const queryKey of [progress, personal]) {
    client.setQueryDefaults(queryKey, { queryFn: () => { reads.push(queryKey); return 24; } });
  }
  const unsubscribe = new QueryObserver(client, { queryKey: progress, staleTime: 60_000 }).subscribe(() => {});
  try {
    await save();
    assert.deepEqual(reads, [progress]);
    assert.equal(client.getQueryData(progress), 24);
    assert.equal(stale(personal), true);
  } finally {
    unsubscribe();
  }
});

test("al cambiar el usuario durante la edición no se recargan las consultas personales", async () => {
  const { save, stale } = setup("edit", (viewer) => { viewer.id = 8; });
  await save();
  for (const key of projectKeys(9)) assert.equal(stale(key), true);
  for (const key of [...viewerKeys(7), ...viewerKeys(8)]) assert.equal(stale(key), false);
});

test("si falla la edición se conserva la caché", async () => {
  const { save, stale } = setup("edit", () => { throw new Error("No se pudo guardar"); });
  await assert.rejects(save(), /No se pudo guardar/);
  for (const key of [...affected, ...unrelated]) assert.equal(stale(key), false);
});

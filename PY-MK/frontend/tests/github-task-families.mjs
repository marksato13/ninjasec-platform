import assert from "node:assert/strict";
import { test } from "node:test";
import { groupGitHubTasks, groupGitHubTasksByProject, issueRepository, orderIssueFamilies } from "../src/lib/github-task-families.ts";

const issue = (repository_id, number, parent_number = null) =>
  ({ repository_id, number, parent_number });
const order = (items) => orderIssueFamilies(items).map((i) => `${i.repository_id}:${i.number}`);

test("un hito con números repetidos mantiene un bloque por repositorio", () => {
  const tasks = [issue(2, 11, 10), issue(1, 12, 10), issue(2, 10), issue(1, 10), issue(1, 11, 10)];
  const original = structuredClone(tasks);
  assert.deepEqual(order(tasks), ["1:10", "1:11", "1:12", "2:10", "2:11"]);
  assert.deepEqual(tasks, original);
});

test("una subtarea de tercer nivel queda junto a su padre antes del hermano y la familia siguiente", () => {
  const tasks = [issue(1, 20), issue(1, 5, 31), issue(1, 31, 10), issue(1, 32, 10), issue(1, 10)];
  assert.deepEqual(order(tasks), ["1:10", "1:31", "1:5", "1:32", "1:20"]);
});

test("si el padre queda fuera del filtro conserva el contexto y no lo toma de otro repositorio", () => {
  const hidden = { ...issue(2, 17, 10), parent_title: "Otra persona" };
  const items = orderIssueFamilies([issue(2, 14), hidden, issue(1, 10), issue(2, 16, 10)]);
  assert.deepEqual(items.map((item) => item.number), [10, 16, 17, 14]);
  assert.equal(items[2].parent_title, "Otra persona");
});

test("un ciclo o registros repetidos no ocultan tareas ni duplican el foco", () => {
  assert.deepEqual(order([issue(1, 9, 8), issue(1, 8, 9), issue(1, 8, 9)]), ["1:8", "1:9"]);
  assert.deepEqual(order([]), []);
});

test("un hito llamado «Sin hito asignado» queda separado de las tareas sin hito, que van al final", () => {
  const unassigned = { ...issue(1, 1), milestone: null, status: "pending" };
  const named = { ...issue(1, 2), milestone: "Sin hito asignado", status: "done" };
  assert.deepEqual(groupGitHubTasks([unassigned, named]), [
    { milestone: "Sin hito asignado", items: [named], done: 1 },
    { milestone: null, items: [unassigned], done: 0 },
  ]);
});

test("el filtro de estado elimina los grupos vacíos y cuenta solo las tareas visibles", () => {
  const pending = { ...issue(1, 3), milestone: null, status: "pending" };
  const done = { ...issue(1, 4), milestone: null, status: "done" };
  const named = { ...issue(1, 5), milestone: "Sin hito asignado", status: "done" };
  assert.deepEqual(groupGitHubTasks([named, done, pending], "pending"), [
    { milestone: null, items: [pending], done: 0 },
  ]);
});

test("una tarea hecha duplicada cuenta una sola vez y conserva la del mismo número en otro repositorio", () => {
  const done = { ...issue(1, 10), milestone: "Entrega", status: "done" };
  const pending = { ...issue(2, 10), milestone: "Entrega", status: "pending" };
  assert.deepEqual(groupGitHubTasks([pending, done, { ...done }]), [
    { milestone: "Entrega", items: [done, pending], done: 1 },
  ]);
});

test("la referencia mantiene dueño y repositorio aunque se repitan nombre y número", () => {
  for (const slug of ["acme/web", "acme/api", "otro/web"]) {
    const task = { ...issue(9, 44), url: `https://github.com/${slug}/issues/44` };
    assert.equal(issueRepository(task), slug);
  }
});

test("una URL ajena al issue usa la referencia local del repositorio", () => {
  for (const url of [
    "https://github.com/acme/web/issues/45",
    "https://github.com/acme/web/pull/44",
    "https://github.com.example.org/acme/web/issues/44",
    "sin enlace",
  ]) {
    assert.equal(issueRepository({ ...issue(9, 44), url }), "Repositorio 9", url);
  }
});

test("filtrar por repositorio conserva la familia y recalcula los hitos sin alterar la lista original", () => {
  const parent = { ...issue(9, 44), milestone: "Entrega", status: "done" };
  const child = { ...issue(9, 12, 44), milestone: "Entrega", status: "pending" };
  const other = { ...parent, repository_id: 7 };
  const unassigned = { ...issue(9, 22), milestone: null, status: "done" };
  const tasks = [child, other, unassigned, parent];
  const original = structuredClone(tasks);
  assert.deepEqual(groupGitHubTasks(tasks, "", 9), [
    { milestone: "Entrega", items: [parent, child], done: 1 },
    { milestone: null, items: [unassigned], done: 1 },
  ]);
  assert.deepEqual(groupGitHubTasks(tasks, "", null), [
    { milestone: "Entrega", items: [other, parent, child], done: 2 },
    { milestone: null, items: [unassigned], done: 1 },
  ]);
  assert.deepEqual(tasks, original);
});

test("combinar repositorio y estado conserva el contexto del padre oculto y descarta hitos vacíos", () => {
  const parent = { ...issue(9, 44), milestone: "Entrega", status: "done" };
  const child = { ...issue(9, 12, 44), parent_title: "Despliegue", milestone: "Entrega", status: "pending" };
  const other = { ...child, repository_id: 7, milestone: "Revisión" };
  const tasks = [parent, child, other];
  assert.deepEqual(groupGitHubTasks(tasks, "pending", 9), [
    { milestone: "Entrega", items: [child], done: 0 },
  ]);
  assert.deepEqual(groupGitHubTasks(tasks, "done", 7), []);
});

const linkedIssues = [
  { ...issue(1, 44), milestone: "Entrega", branch: "feature/44", status: "pending" },
  { ...issue(1, 12, 44), parent_title: "Entrega", milestone: "Entrega", branch: null, status: "pending" },
  { ...issue(1, 13), milestone: null, branch: "feature/13", status: "done" },
  { ...issue(1, 14), milestone: undefined, branch: "   ", status: "pending" },
  { ...issue(1, 15), milestone: "Sin hito asignado", branch: "", status: "done" },
  { ...issue(2, 44), milestone: "Entrega", branch: null, status: "done" },
];

for (const [filter, expected] of [
  ["all", ["1:44", "1:12", "2:44", "1:15", "1:13", "1:14"]],
  ["missing-branch", ["1:12", "2:44", "1:15", "1:14"]],
  ["missing-milestone", ["1:13", "1:14"]],
  ["missing-both", ["1:14"]],
  ["complete", ["1:44"]],
]) {
  test(`el filtro de vínculos ${filter} distingue hitos reales y ramas sin declarar`, () => {
    const groups = groupGitHubTasks(linkedIssues, "", null, filter);
    const keys = groups.flatMap(({ items }) => items.map((item) => `${item.repository_id}:${item.number}`));
    assert.deepEqual(keys, expected);
    if (filter === "all") assert.deepEqual(groups, groupGitHubTasks(linkedIssues));
  });
}

test("al combinar vínculos, estado y repositorio se cuentan solo los issues visibles, con su contexto", () => {
  const original = structuredClone(linkedIssues);
  const tasks = [...linkedIssues, { ...linkedIssues[4] }];
  assert.deepEqual(groupGitHubTasks(tasks, "pending", 1, "missing-branch"), [
    { milestone: "Entrega", items: [linkedIssues[1]], done: 0 },
    { milestone: null, items: [linkedIssues[3]], done: 0 },
  ]);
  assert.deepEqual(groupGitHubTasks(tasks, "done", 1, "missing-branch"), [
    { milestone: "Sin hito asignado", items: [linkedIssues[4]], done: 1 },
  ]);
  assert.deepEqual(groupGitHubTasks(tasks, "done", 1, "missing-both"), []);
  assert.deepEqual(linkedIssues, original);
});

const parent = {
  ...issue(1, 44), project_id: 9, project_name: "Portal", milestone: "Entrega", status: "done", branch: "fix/44",
};
const child = {
  ...parent, number: 3, parent_number: 44, parent_title: "Portada", status: "pending", branch: null,
};
const secondRepo = { ...parent, repository_id: 2, status: "pending", branch: null };
const otherProject = { ...secondRepo, project_id: 13, repository_id: 3 };

test("los proyectos homónimos no mezclan recuentos aunque coincidan el hito y el número de issue", () => {
  const tasks = [otherProject, parent];
  assert.deepEqual(groupGitHubTasksByProject(tasks), [
    { projectId: 9, projectName: "Portal", milestone: "Entrega", items: [parent], done: 1 },
    { projectId: 13, projectName: "Portal", milestone: "Entrega", items: [otherProject], done: 0 },
  ]);
});

test("un hito reúne repositorios del mismo proyecto y mantiene al padre antes de su subtarea una sola vez", () => {
  const tasks = [secondRepo, child, parent, { ...child }];
  const original = structuredClone(tasks);
  assert.deepEqual(groupGitHubTasksByProject(tasks), [
    { projectId: 9, projectName: "Portal", milestone: "Entrega", items: [parent, child, secondRepo], done: 1 },
  ]);
  assert.deepEqual(tasks, original);
});

test("ordena los proyectos por nombre e identificador y deja los issues sin hito al final de cada proyecto", () => {
  const first = { ...otherProject, project_id: 21, project_name: "Áreas", repository_id: 4 };
  const named = { ...parent, number: 45, milestone: "Sin hito asignado" };
  const missing = { ...parent, number: 46, milestone: null };
  const groups = groupGitHubTasksByProject([otherProject, missing, named, parent, first]);
  assert.deepEqual(groups.map(({ projectId, milestone }) => [projectId, milestone]), [
    [21, "Entrega"], [9, "Entrega"], [9, "Sin hito asignado"], [9, null], [13, "Entrega"],
  ]);
});

test("los filtros de proyecto, repositorio, estado y vínculos mantienen el contexto del padre oculto", () => {
  const tasks = [otherProject, secondRepo, child, parent];
  assert.deepEqual(groupGitHubTasksByProject(tasks, "pending", 1, "missing-branch", 9), [
    { projectId: 9, projectName: "Portal", milestone: "Entrega", items: [child], done: 0 },
  ]);
  assert.deepEqual(groupGitHubTasksByProject(tasks, "", null, "all", 13), [
    { projectId: 13, projectName: "Portal", milestone: "Entrega", items: [otherProject], done: 0 },
  ]);
  assert.deepEqual(groupGitHubTasksByProject(tasks, "", 1, "all", 13), []);
  assert.deepEqual(groupGitHubTasksByProject(tasks, "pending", null, "complete", 9), []);
  assert.deepEqual(groupGitHubTasksByProject(tasks, "", null, "all", 99), []);
});

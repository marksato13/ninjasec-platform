import assert from "node:assert/strict";
import { test } from "node:test";
import { orderIssueFamilies } from "../src/lib/github-task-families.ts";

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

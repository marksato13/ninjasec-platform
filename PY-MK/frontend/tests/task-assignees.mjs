import assert from "node:assert/strict";
import { test } from "node:test";
import { assigneeLabel, taskAssignees } from "../src/lib/task-assignees.ts";

const member = (id, userId, overrides = {}) => ({
  id, user_id: userId, project_id: 9, user_role_code: "collaborator", user_name: "Daniel Soto",
  ...overrides,
});

test("el responsable se identifica por usuario aunque falte el nombre", () => {
  assert.equal(assigneeLabel(17, "Daniel Soto"), "Daniel Soto · Usuario #17");
  for (const name of [undefined, null, "", "   "]) {
    assert.equal(assigneeLabel(17, name), "Usuario #17");
  }
});

test("dos homónimos conservan su orden y su número de usuario, sin repetir membresías", () => {
  const members = [member(102, 38), member(101, 17), member(103, 38)];
  const original = structuredClone(members);
  assert.deepEqual(taskAssignees(members, 9, 1), [
    { userId: 38, label: "Daniel Soto · Usuario #38" },
    { userId: 17, label: "Daniel Soto · Usuario #17" },
  ]);
  assert.deepEqual(members, original);
});

test("la opción sin nombre no expone el correo del colaborador", () => {
  const unnamed = member(101, 17, { user_name: null, user_email: "privado@example.test" });
  assert.deepEqual(taskAssignees([unnamed], 9, 1), [{ userId: 17, label: "Usuario #17" }]);
});

test("solo incluye colaboradores del proyecto elegido aunque estén en varios equipos", () => {
  const members = [
    member(101, 17, { project_id: 8, user_name: "Otro proyecto" }),
    member(102, 19, { project_id: 8 }),
    member(103, 20, { user_role_code: "admin" }),
    member(104, 21, { user_role_code: "client" }),
    member(105, 22, { user_role_code: null }),
    member(106, 17),
  ];
  assert.deepEqual(taskAssignees(members, 9, 1), [{ userId: 17, label: "Daniel Soto · Usuario #17" }]);
  assert.deepEqual(taskAssignees(members, 7, 1), []);
});

test("el administrador que crea la tarea ya tiene una opción propia y no se repite en la lista", () => {
  for (const role of ["admin", "collaborator"]) {
    const self = member(101, 17, { user_role_code: role });
    assert.deepEqual(taskAssignees([self], 9, 17), []);
  }
  assert.deepEqual(taskAssignees([], 9, 17), []);
});

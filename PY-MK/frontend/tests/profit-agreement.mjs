import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "@/lib/labels" ? "./labels.ts" : specifier, context);
  },
});
const { profitAgreementSchema } = await import("../src/lib/validation.ts");
hooks.deregister();

function draft(rule) {
  return {
    period: "2026-12", currency: "PEN", rule, income_minor: "500,01",
    shares: [
      { partner_id: "7", contribution_minor: "120,50", basis_points: "33,33" },
      { partner_id: "9", contribution_minor: "5.40", basis_points: "66.67" },
    ],
    costs: [{ reference: "Ejecución", partner_id: "9", amount_minor: "60,29" }],
  };
}

test("al alternar reglas se conservan los porcentajes del borrador, los aportes y el costo de cada aliado", () => {
  const agreement = draft("percent");
  const original = structuredClone(agreement);
  agreement.rule = "contributions";
  const byContribution = profitAgreementSchema.parse(agreement);
  assert.deepEqual(byContribution, {
    period: "2026-12", currency: "PEN", rule: "contributions", income_minor: 50001,
    shares: [
      { partner_id: 7, contribution_minor: 12050, basis_points: 0 },
      { partner_id: 9, contribution_minor: 540, basis_points: 0 },
    ],
    costs: [{ reference: "Ejecución", partner_id: 9, amount_minor: 6029 }],
  });
  agreement.rule = "percent";
  assert.deepEqual(profitAgreementSchema.parse(agreement), {
    ...byContribution, rule: "percent",
    shares: [
      { partner_id: 7, contribution_minor: 12050, basis_points: 3333 },
      { partner_id: 9, contribution_minor: 540, basis_points: 6667 },
    ],
  });
  assert.deepEqual(agreement, original);
});

test("por aportes se envían ceros aunque los porcentajes ocultos estén vacíos o mal escritos", () => {
  const agreement = draft("contributions");
  agreement.shares[0].basis_points = "";
  agreement.shares[1].basis_points = "66,678";
  const original = structuredClone(agreement);
  const result = profitAgreementSchema.parse(agreement);
  assert.deepEqual(result.shares.map((share) => share.basis_points), [0, 0]);
  assert.deepEqual(agreement, original);
});

test("los porcentajes visibles requieren un valor válido y deben sumar exactamente 100 %", () => {
  const agreement = draft("percent");
  for (const value of ["", "66,678", "66,66", "66,68"]) {
    agreement.shares[1].basis_points = value;
    assert.equal(profitAgreementSchema.safeParse(agreement).success, false, value);
  }
});

test("el reparto por aportes exige un aporte positivo y costos válidos de los participantes", () => {
  const agreement = draft("contributions");
  for (const share of agreement.shares) share.contribution_minor = "0";
  assert.equal(profitAgreementSchema.safeParse(agreement).success, false);
  agreement.shares[0].contribution_minor = "0,01";
  assert.equal(profitAgreementSchema.safeParse(agreement).success, true);
  agreement.costs[0].partner_id = "12";
  assert.equal(profitAgreementSchema.safeParse(agreement).success, false);
  agreement.costs[0].partner_id = "9";
  agreement.costs[0].amount_minor = "60,291";
  assert.equal(profitAgreementSchema.safeParse(agreement).success, false);
});

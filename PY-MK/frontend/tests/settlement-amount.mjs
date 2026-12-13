import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSettlementAmount } from "../src/lib/settlement-amount.ts";

test("Convierte a céntimos sin redondear, con coma o punto decimal", () => {
  for (const [value, amountMinor] of [
    ["0,01", 1], ["0.1", 10], ["0,29", 29], ["1.15", 115],
    ["12", 1200], ["12,5", 1250], ["12.50", 1250],
  ]) {
    assert.deepEqual(parseSettlementAmount(value), { amountMinor }, value);
  }
});

test("Acepta hasta 1 000 000 000 céntimos inclusive", () => {
  assert.deepEqual(parseSettlementAmount("9999999,99"), { amountMinor: 999_999_999 });
  for (const value of ["10000000", "10000000,00", "10000000.00"]) {
    assert.deepEqual(parseSettlementAmount(value), { amountMinor: 1_000_000_000 }, value);
  }
});

test("Rechaza cero en todos los formatos y señala el mínimo", () => {
  for (const value of ["0", "0.0", "0,00", "000.00"]) {
    assert.match(parseSettlementAmount(value).error, /0,01/, value);
  }
});

test("Rechaza desde un céntimo sobre el máximo", () => {
  for (const value of ["10000000.01", "10000000,01", "999999999.99"]) {
    assert.match(parseSettlementAmount(value).error, /10 000 000,00/, value);
  }
});

test("Rechaza formatos incompletos, ambiguos o con más de dos decimales", () => {
  for (const value of ["", " ", "-1", "+1", ".01", "1,", "1.001", "0,009", "1e3", "1,000.00", "1.2.3", "12 soles"]) {
    assert.match(parseSettlementAmount(value).error, /dos decimales/, value);
  }
});

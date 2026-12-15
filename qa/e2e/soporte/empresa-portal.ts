import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CUENTAS, type Cuenta } from "./sesion";

// Los dos clientes del seed habitual comparten empresa. No cambiar sus vínculos.
export function secondCustomer(): Cuenta {
  const gha = process.env.GITHUB_ACTIONS === "true" && process.env.CI === "true";
  if (!gha && process.env.NINJASEC_QA_DISPOSABLE !== "1") {
    return CUENTAS.clienteOtraOrg;
  }
  if (process.env.NINJASEC_BASE_URL !== "http://localhost:3018") {
    throw new Error("El cliente sintético requiere el Compose local desechable de QA.");
  }
  const account = {
    email: `portal-${randomUUID()}@example.com`,
    password: randomBytes(24).toString("hex"),
  };
  const root = resolve(__dirname, "../..");
  const fixture = readFileSync(resolve(root, "fixtures/portal_ci.py"), "utf8");
  try {
    execFileSync("docker", [
      "compose", "exec", "-T", "-e", "NINJASEC_TEST_FIXTURE=portal-ci",
      "backend", "python", "-B", "-c", fixture,
    ], {
      cwd: resolve(root, "../PY-MK/infra"),
      input: JSON.stringify(account),
      stdio: ["pipe", "ignore", "ignore"],
      timeout: 30_000,
    });
  } catch {
    throw new Error("No se pudo preparar la segunda organización en el Compose de QA.");
  }
  return account as Cuenta;
}

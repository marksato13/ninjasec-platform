import { expect, test } from "@playwright/test";

import { CUENTAS, iniciarSesion } from "../soporte/sesion";

test("Topes de revisión y seguimiento de la última versión por solicitud", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.superAdmin);

  // Un solo login. Tanto las consultas como el guardado comercial se resuelven en memoria.
  const created = new Date().toISOString();
  const due = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const request = { status: "quoted", line_id: null, client_id: 901, priority: "medium", created_at: created };
  const quote = { valid_until: due, total: "1200.00", currency: "PEN", version: 1, review_pending: false };
  const changes: unknown[] = [];
  let failFirstRead = true;
  await page.route(/\/api\/v1\/(work-requests|clients|quotes)(\/.*|\?.*)?$/, async route => {
    const call = route.request();
    const path = new URL(call.url()).pathname.replace(/\/$/, "");
    if (path.endsWith("/quotes/review-policy") && call.method() === "PUT") {
      changes.push(call.postDataJSON());
      return route.fulfill({ json: changes[0] });
    }
    if (call.method() !== "GET") return route.abort();
    if (path.endsWith("/quotes/review-policy")) {
      if (failFirstRead) {
        failFirstRead = false;
        return route.fulfill({ status: 500, json: { detail: "Lectura simulada" } });
      }
      return route.fulfill({ json: changes[0] ?? { PEN: "1000.00", USD: "450.00" } });
    }
    if (path.endsWith("/clients")) return route.fulfill({ json: [{ id: 901, company_name: "Cliente de prueba" }] });
    if (path.endsWith("/work-requests")) return route.fulfill({ json: [
      { ...request, id: 71, title: "Instalación piloto" },
      { ...request, id: 72, title: "Soporte piloto" },
    ] });
    if (path.endsWith("/quotes")) return route.fulfill({ json: [
      { ...quote, request_id: 71, id: 1, number: "COT-71-1", status: "draft", review_pending: !changes.length },
      { ...quote, request_id: 72, id: 2, number: "COT-72-1", status: "superseded" },
      { ...quote, request_id: 72, id: 3, number: "COT-72-2", status: "sent", version: 2 },
    ] });
    return route.abort();
  });

  await page.goto("/dashboard/work-requests?queue=due");
  const dueQuote = page.getByRole("link", { name: "COT-72-2" });
  const draft = page.getByRole("link", { name: "COT-71-1" });
  await expect(dueQuote).toBeVisible();
  await expect(draft).toHaveCount(0);
  await page.getByRole("button", { name: /^En gerencia/ }).click();
  await expect(page).toHaveURL(/queue=review/);
  await expect(draft).toBeVisible();
  await expect(dueQuote).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Topes de revisión" }).click();
  const dialog = page.getByRole("dialog", { name: "Topes de revisión" });
  const save = dialog.getByRole("button", { name: "Guardar topes" });
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(save).toHaveCount(0);
  await dialog.getByRole("button", { name: "Reintentar" }).click();
  const amount = dialog.getByRole("textbox", { name: /Importe en PEN/ });
  await expect(amount).toHaveValue("1000.00");
  await expect(save).toBeDisabled();
  await amount.fill("0");
  await save.click();
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  expect(changes).toHaveLength(0);
  await amount.fill("1500,25");
  await save.click();
  await expect(dialog).toBeHidden();
  expect(changes).toEqual([{ PEN: "1500.25", USD: "450.00" }]);
  await expect(page.getByText("Ninguna solicitud con estos filtros.")).toBeVisible();
  await page.getByRole("button", { name: /^Borradores/ }).click();
  await expect(draft).toBeVisible();
});

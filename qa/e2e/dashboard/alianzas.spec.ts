import { expect, test } from "@playwright/test";

import { CUENTAS, iniciarSesion } from "../soporte/sesion";

test("Alianzas consulta el reparto al abrir Finanzas y retira los importes al perder el permiso", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.superAdmin);

  const projectId = 9428;
  const tracking = {
    id: projectId, name: "Proyecto de alianzas", description: null, line: "dev", status: "active",
    phase: "implementacion", paused: false, start_date: null, end_date: null, last_activity_at: null,
    can_manage: true, can_manage_team: true, has_client: false, has_github_repository: false,
    progress_percent: 0, tasks_total: 0, tasks_done: 0,
    phases: [{
      key: "implementacion", label: "Desarrollo", state: "current", description: "Entrega piloto",
      source: "linea", percent: 0, weight: 1, tasks_total: 0, tasks_done: 0,
    }],
    now: [], next_up: [], next_tasks: [], team: [], devices: [], candidate_devices: null, updates: [],
  };
  const partner = { id: 9, name: "Aliado de prueba" };
  const settlement = { id: 5, assignment_id: 8, concept: "Abono piloto", amount_minor: 12345, currency: "PEN" };
  let canViewFinances = true;
  let profitReads = 0;
  const writes: string[] = [];

  // La sesión usa el flujo habitual. El detalle y los permisos del proyecto son sintéticos.
  await page.route(/\/api\/v1\/(alliances|tracking|requirements|projects|payment-milestones|users)(\/.*|\?.*)?$/, async route => {
    const call = route.request();
    const path = new URL(call.url()).pathname.replace(/\/$/, "");
    if (call.method() !== "GET") {
      writes.push(call.method());
      return route.abort();
    }
    if (path.endsWith("/users") || path.endsWith("/inbox")) return route.fulfill({ json: [] });
    if (path.endsWith("/tracking/projects/" + projectId)) return route.fulfill({ json: tracking });
    if (path.endsWith("/projects/" + projectId + "/plan")) return route.fulfill({ json: {
      can_manage: true, phase: tracking.phase, approved: null, draft: null, next_action: null,
      required_total: 0, required_closed: 0,
    } });
    if (path.endsWith("/requirements/projects/" + projectId)) return route.fulfill({ json: {
      project_id: projectId, versions: [], approved_number: null, can_write: true, can_send: true, can_decide: false,
    } });
    if (path.endsWith("/payment-milestones/projects/" + projectId)) return route.fulfill({ json: {
      project_id: projectId, can_manage: false, milestones: [], totals: [],
    } });
    if (path.endsWith("/alliances/projects/" + projectId)) return route.fulfill({ json: {
      can_manage: true, can_view_finances: canViewFinances, partners: [partner],
      assignments: [{ id: 8, partner_id: partner.id, partner_name: partner.name }],
      deliveries: [{ id: 3, assignment_id: 8, title: canViewFinances ? "Primera entrega" : "Entrega revisada", shared: false }],
      settlements: canViewFinances ? [settlement] : [],
    } });
    if (path.endsWith("/alliances/projects/" + projectId + "/profit")) {
      profitReads++;
      if (!canViewFinances) return route.fulfill({ status: 403, json: { detail: "Acceso revocado" } });
      return route.fulfill({ json: [{
        id: 1, version: 1, period: "2026-12", currency: "PEN", status: "confirmed",
        allocations: [{ partner_id: partner.id, contribution_minor: 0, cost_minor: 3500, payout_minor: 98765 }],
      }] });
    }
    return route.abort();
  });

  await page.goto("/dashboard/projects/" + projectId + "/centro?seccion=alianzas");
  const panel = page.getByRole("region", { name: "Alianzas del proyecto" });
  const finances = panel.getByRole("button", { name: "Finanzas" });
  const delivery = panel.getByRole("button", { name: "Registrar entrega" });
  await expect(panel.getByText("Primera entrega")).toBeVisible();
  await expect(delivery).toBeVisible();
  await expect(finances).toHaveAttribute("aria-expanded", "false");
  await expect(panel).not.toContainText(/Abono piloto|123[.,]45|987[.,]65/);
  expect(profitReads).toBe(0);

  await finances.focus();
  await page.keyboard.press("Enter");
  await expect(finances).toHaveAttribute("aria-expanded", "true");
  await expect(panel.getByText("Abono piloto")).toBeVisible();
  await expect(panel.getByText(/123[.,]45/)).toBeVisible();
  await expect(panel.getByText(/987[.,]65/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Registrar liquidación" })).toBeVisible();
  expect(profitReads).toBe(1);

  canViewFinances = false;
  await page.reload();
  await expect(panel.getByText("Entrega revisada")).toBeVisible();
  await expect(delivery).toBeVisible();
  await expect(finances).toHaveCount(0);
  await expect(panel).not.toContainText(/Abono piloto|123[.,]45|987[.,]65|liquidaci|reparto/i);
  expect(profitReads).toBe(1);
  expect(writes).toEqual([]);
});

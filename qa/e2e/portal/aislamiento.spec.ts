import { test, expect, type APIRequestContext } from "@playwright/test";
import { secondCustomer } from "../soporte/empresa-portal";
import { CUENTAS, iniciarSesion, obtenerToken } from "../soporte/sesion";

/**
 * Aislamiento multi-tenant desde el portal del cliente.
 *
 * Es el riesgo más caro de NinjaSec: 24 de 41 modelos llevan
 * `organization_id`, y una fuga aquí significa que un cliente ve los datos
 * de otro. Ya pasó una vez -- `GET /products` no filtraba (20-P-08) -- y se
 * detectó leyendo el código, no por una prueba.
 *
 * `AGENTS.md` fija la regla: datos de otra organización devuelven **404**,
 * no 403, para no confirmar que existen. Estas pruebas la vigilan.
 */

test("un cliente entra a su portal", async ({ page }) => {
  await iniciarSesion(page, CUENTAS.cliente);
  await expect(page).toHaveURL(/\/portal/);
});

type Customer = { id: number; organization_id: number };

async function ownCustomer(request: APIRequestContext, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.get("/api/v1/clients/", { headers });
  expect(response.status(), "La lista propia debe responder con éxito").toBe(200);
  const list: unknown = await response.json();
  expect(Array.isArray(list), "Se esperaba una lista de clientes").toBe(true);
  const rows = list as Customer[];
  expect(rows.length, "Cada cliente de prueba necesita exactamente una ficha propia").toBe(1);
  const { id, organization_id } = rows[0];
  for (const key of [id, organization_id]) {
    expect(Number.isSafeInteger(key) && key > 0, "Identificador inválido").toBe(true);
  }
  const read = (customerId: number) => request.get(`/api/v1/clients/${customerId}`, { headers });
  const detail = await read(id);
  expect(detail.status(), "La ficha propia debe ser accesible").toBe(200);
  const own = await detail.json();
  expect(own.id).toBe(id);
  expect(own.organization_id).toBe(organization_id);
  return { id, organization_id, read };
}

async function separateCustomers(request: APIRequestContext) {
  const a = await ownCustomer(request, await obtenerToken(request, CUENTAS.cliente));
  const b = await ownCustomer(request, await obtenerToken(request, secondCustomer()));
  expect(b.organization_id, "La prueba requiere dos empresas distintas").not.toBe(a.organization_id);
  expect(b.id).not.toBe(a.id);
  return { a, b };
}

test("el portal no expone datos de otra organización", { tag: "@portal-listas" }, async ({ request }) => {
  await separateCustomers(request);
});

test("pedir un recurso de otra organización devuelve 404, no 403", { tag: "@portal-cruce" }, async ({ request }) => {
  const { a, b } = await separateCustomers(request);
  expect((await a.read(b.id)).status(), "A consulta la ficha de B").toBe(404);
  expect((await b.read(a.id)).status(), "B consulta la ficha de A").toBe(404);
});

test("el portal del cliente no da acceso a la administración", async ({
  request,
}) => {
  const token = await obtenerToken(request, CUENTAS.cliente);

  await ownCustomer(request, token);
  // Una sesión inválida (401) no demuestra que el rol cliente carezca de acceso.
  // Endpoints que un cliente no debe poder tocar bajo ninguna circunstancia.
  for (const ruta of ["/api/v1/users", "/api/v1/audit", "/api/v1/leads"]) {
    const r = await request.get(ruta, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(
      [403, 404],
      `un cliente obtuvo ${r.status()} en ${ruta}`,
    ).toContain(r.status());
  }
});

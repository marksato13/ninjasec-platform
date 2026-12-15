import { expect, test, type Browser, type Page } from "@playwright/test";

import { CUENTAS, iniciarSesion } from "../soporte/sesion";

/**
 * Directorio de Carnalitos (/dashboard/collaborators).
 *
 * Los estados se fijan interceptando SOLO las lecturas GET de /collaborators/:
 * así se distingue error, equipo vacío y "sin resultados" sin crear ni borrar
 * perfiles en la base. Ninguna prueba escribe.
 */

const PERFILES = [
  { id: 901, user_id: 9001, full_name: "Ana Quispe", position_title: "Analista SOC", seniority: "Senior", availability_status: "available", area: "Seguridad", skills_json: '["FortiGate","Wazuh","Python"]', approved_skills: ["FortiGate", "Wazuh"], photo_url: null, bio: null },
  { id: 902, user_id: 9002, full_name: "Bruno Rojas", position_title: "Desarrollador", seniority: "Mid", availability_status: "busy", area: "Tecnología", skills_json: '["Next.js","FastAPI"]', approved_skills: ["FastAPI"], photo_url: null, bio: null },
  { id: 903, user_id: 9003, full_name: "Carla Ñahui", position_title: "Soporte de redes", seniority: "Junior", availability_status: "partial", area: "Operaciones", skills_json: '["Cisco","MikroTik","Linux","Bash","Zabbix"]', approved_skills: ["Cisco"], photo_url: null, bio: null },
];

async function fijarColaboradores(page: Page, respuesta: { status: number; body: unknown }) {
  await page.route(/\/api\/v1\/collaborators\/?(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await route.fulfill({ status: respuesta.status, contentType: "application/json", body: JSON.stringify(respuesta.body) });
  });
}

// Un solo login para todo el archivo: el backend limita los intentos por minuto
// (429) y cinco logins seguidos lo disparan.
let sesion: Awaited<ReturnType<ReturnType<Page["context"]>["storageState"]>> | undefined;

async function iniciarUnaVez(browser: Browser, baseURL: string | undefined) {
  if (sesion) return;
  const contexto = await browser.newContext({ baseURL });
  const pagina = await contexto.newPage();
  await iniciarSesion(pagina, CUENTAS.superAdmin);
  sesion = await contexto.storageState();
  await contexto.close();
}

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ browser }, info) => {
  await iniciarUnaVez(browser, info.project.use.baseURL);
});
test.use({ storageState: async ({}, use) => { await use(sesion); } });

async function abrir(page: Page) {
  await page.goto("/dashboard/collaborators");
  await expect(page.getByRole("heading", { name: "Carnalitos", level: 2 })).toBeVisible();
}

test.describe("Carnalitos: un CTA y estados que no se mezclan", () => {
  test("con equipo: un solo «Nuevo carnalito», búsqueda y contador", async ({ page }) => {
    await fijarColaboradores(page, { status: 200, body: PERFILES });
    await abrir(page);

    await expect(page.getByRole("button", { name: "Nuevo carnalito" })).toHaveCount(1);
    await expect(page.getByText("3 carnalitos", { exact: true })).toBeVisible();

    await page.getByRole("searchbox").fill("bruno");
    await expect(page.getByText("1 de 3 carnalitos")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(1);
  });

  test("filtros sin coincidencias: aviso propio con «Limpiar filtros», sin CTA duplicado", async ({ page }) => {
    await fijarColaboradores(page, { status: 200, body: PERFILES });
    await abrir(page);

    await page.getByRole("searchbox").fill("nadie-con-este-nombre");
    await expect(page.getByText("Ningún carnalito coincide")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nuevo carnalito" })).toHaveCount(1);

    await page.getByRole("button", { name: "Limpiar filtros" }).click();
    await expect(page.getByRole("article")).toHaveCount(3);
    await expect(page.getByRole("searchbox")).toBeFocused();
  });

  test("equipo vacío: ancho completo, sin «0 de 0» ni filtros ni segundo CTA", async ({ page }) => {
    await fijarColaboradores(page, { status: 200, body: [] });
    await abrir(page);

    const vacio = page.getByText("Todavía no hay carnalitos");
    await expect(vacio).toBeVisible();
    await expect(page.getByText(/0 de 0/)).toHaveCount(0);
    await expect(page.getByRole("search")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Nuevo carnalito" })).toHaveCount(1);

    // Ocupa el ancho del contenido, no una columna de la rejilla.
    const aviso = vacio.locator("xpath=..");
    const cabecera = page.getByRole("heading", { name: "Carnalitos", level: 2 }).locator("xpath=ancestor::header[1]");
    const [a, c] = await Promise.all([aviso.boundingBox(), cabecera.boundingBox()]);
    expect(Math.abs((a?.width ?? 0) - (c?.width ?? 0))).toBeLessThan(2);
  });

  test("error de carga: alerta con reintento, sin vacío ni contador", async ({ page }) => {
    await fijarColaboradores(page, { status: 500, body: { detail: "Fallo simulado" } });
    await abrir(page);

    await expect(page.getByRole("alert").filter({ hasText: "No se pudo cargar el directorio" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Reintentar/ })).toBeVisible();
    await expect(page.getByText("Todavía no hay carnalitos")).toHaveCount(0);
    await expect(page.getByText(/\d+ de \d+/)).toHaveCount(0);
  });

  test("móvil 390 px: filtros plegados tras «Filtros» y sin scroll horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fijarColaboradores(page, { status: 200, body: PERFILES });
    await abrir(page);

    const alternar = page.getByRole("button", { name: /^Filtros/ });
    await expect(alternar).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("combobox", { name: "Disponibilidad" })).toBeHidden();

    await alternar.click();
    await expect(page.getByRole("combobox", { name: "Disponibilidad" })).toBeVisible();
    await page.getByRole("combobox", { name: "Disponibilidad" }).selectOption("busy");
    await expect(alternar).toHaveText(/Filtros \(1\)/);
    await expect(page.getByRole("button", { name: "Quitar filtro disponibilidad Ocupado" })).toBeVisible();

    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desborde).toBeLessThanOrEqual(0);
  });
});

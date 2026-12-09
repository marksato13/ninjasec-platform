import { expect, test, type Page } from "@playwright/test";

/**
 * Páginas públicas interiores sobre el sistema de la portada (#362):
 * una sola marca, tres áreas, menú configurable, teclado, movimiento
 * reducido, logo estable a 320 y 390 px y póster con red lenta.
 */

const PAGINAS = [
  { ruta: "/nosotros", titulo: /Un solo equipo/ },
  { ruta: "/servicios", titulo: /Servicios en tres áreas/ },
  { ruta: "/proyectos", titulo: /Lo que hemos construido/ },
  { ruta: "/contacto", titulo: /Cuéntanos qué necesitas/ },
  { ruta: "/login", titulo: /Inicia sesión/ },
];
const PROHIBIDO = /pymes|Ninja Sec|Ninja Dev|Ninja Cloud|Ninja Infra|Lo que hay que saber/i;

async function menuConfigurado(page: Page) {
  await page.route("**/navigation/public", route => route.fulfill({ json: {
    visibles: ["/servicios", "/proyectos", "/nosotros", "/contacto", "/login"],
  } }));
}

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

for (const { ruta, titulo } of PAGINAS) {
  test(`${ruta}: una marca, menú configurado y página actual marcada`, async ({ page }) => {
    const errores: string[] = [];
    page.on("pageerror", e => errores.push(e.message));
    await menuConfigurado(page);
    const respuesta = await page.goto(ruta);
    expect(respuesta!.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titulo);
    await expect(page.locator("header a.logo")).toHaveAttribute("href", "/");
    await expect(page.locator("header nav a")).toHaveText(["Servicios", "Proyectos", "Nosotros", "Contacto"]);
    const actual = ruta === "/login" ? page.locator("header a.ingresar") : page.locator(`header nav a[href="${ruta}"]`);
    await expect(actual).toHaveAttribute("aria-current", "page");
    // En /contacto la llamada de la cabecera sobra: ya estás en el formulario.
    await expect(page.locator("header .acciones a.boton")).toHaveCount(ruta === "/contacto" ? 0 : 1);
    await expect(page.locator("body")).not.toContainText(PROHIBIDO);
    expect(errores).toEqual([]);
  });
}

test("/servicios: tres áreas con escena, destacados del panel y formulario por área", async ({ page }) => {
  await page.route("**/services/homepage", route => route.fulfill({ json: [
    { slug: "fixture", title: "Servicio de prueba", summary: "Resumen", media: {} },
  ] }));
  await page.route("**/services/", route => route.fulfill({ json: [
    { id: 1, title: "Auditoría", category: "seguridad" },
    { id: 2, title: "Firewall", category: "infraestructura" },
    { id: 3, title: "Sistema a medida", category: "desarrollo" },
    { id: 4, title: "AWS", category: "nube" },
  ] }));
  await page.goto("/servicios");
  for (const area of ["ciberseguridad", "infraestructura", "desarrollo"]) {
    await expect(page.locator(`section#${area} [data-escena="${area}"]`)).toHaveCount(1);
  }
  await expect(page.getByRole("heading", { name: "Servicio de prueba" })).toBeVisible();
  await expect(page.locator("optgroup")).toHaveCount(3);
  await expect(page.locator("optgroup").nth(0)).toHaveAttribute("label", "Ciberseguridad");
  await expect(page.locator("option", { hasText: "AWS" })).toHaveCount(0);
});

test("/proyectos: casos por área, anclas conservadas y nube en preparación", async ({ page }) => {
  await page.goto("/proyectos");
  await expect(page.locator("section#desarrollo #plataforma-ninjasec")).toHaveCount(1);
  await expect(page.locator("section#infraestructura #lab-alta-disponibilidad")).toHaveCount(1);
  await expect(page.locator("#en-preparacion #aws")).toHaveCount(1);
  await expect(page.locator("#migracion-firewall")).toHaveCount(0);
  await expect(page.getByText("Alcance:").first()).toBeVisible();
});

test("/login: escena quieta y formulario alcanzable con teclado", async ({ page }) => {
  await page.goto("/login");
  await expect.poll(() => page.locator('[data-escena="portada"] img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("video")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
  await page.keyboard.press("Enter");
  const correo = page.locator('input[type="email"]');
  for (let i = 0; i < 25 && !(await correo.evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(correo).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator('input[autocomplete="current-password"]')).toBeFocused();
});

test("movimiento reducido: póster sin vídeo en nosotros y servicios", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const ruta of ["/nosotros", "/servicios"]) {
    await page.goto(ruta);
    const escenas = page.locator("[data-escena]");
    for (let i = 0; i < await escenas.count(); i++) {
      await escenas.nth(i).scrollIntoViewIfNeeded();
      // `complete` también es true con una imagen rota: se exige que se haya decodificado.
      await expect.poll(() => escenas.nth(i).locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    await expect(page.locator("video")).toHaveCount(0);
  }
});

for (const ancho of [320, 390]) {
  test(`logo a ${ancho} px: misma altura en ambos temas, caja estable y sin desborde`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 800 });
    for (const ruta of ["/", ...PAGINAS.map(p => p.ruta)]) {
      await page.goto(ruta);
      const caja = page.locator("header a.logo");
      const logo = caja.locator("img");
      await expect(logo).toHaveJSProperty("naturalWidth", 296);
      const antes = await caja.boundingBox();
      const altoClaro = await logo.evaluate((img: HTMLImageElement) => {
        const r = img.getBoundingClientRect();
        return Math.min(r.height, r.width * img.naturalHeight / img.naturalWidth);
      });
      await page.getByRole("button", { name: "Tema oscuro" }).click();
      await expect(logo).toHaveJSProperty("naturalWidth", 409);
      expect(await caja.boundingBox()).toEqual(antes);
      const altoOscuro = await logo.evaluate((img: HTMLImageElement) => {
        const r = img.getBoundingClientRect();
        return Math.min(r.height, r.width * img.naturalHeight / img.naturalWidth);
      });
      expect(Math.abs(altoClaro - altoOscuro)).toBeLessThan(1);
      expect(altoOscuro).toBeGreaterThanOrEqual(26);
      await expect(page.locator('header a[href="/login"]')).toBeInViewport();
      await expect(page.getByRole("button", { name: "Abrir menú" })).toBeInViewport();
      const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(desborde).toBe(0);
      await page.getByRole("button", { name: "Tema oscuro" }).click();
    }
  });
}

test("póster de portada con red lenta: título, menú y logo disponibles mientras carga", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let liberar!: () => void;
  const retenido = new Promise<void>(r => { liberar = r; });
  await page.route("**/brand/portada/portada-claro.webp", async route => {
    await retenido;
    await route.continue();
  });
  await page.route("**/brand/portada/portada-claro.{webm,mp4}", route => route.abort());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const poster = page.locator('[data-escena="portada"] > img');
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abrir menú" })).toBeVisible();
  await expect(page.locator("header a.logo img")).toHaveJSProperty("complete", true);
  expect(await poster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(false);
  const escena = await page.locator('[data-escena="portada"]').boundingBox();
  expect(escena!.height).toBeGreaterThan(150);
  liberar();
  await expect(poster).toHaveJSProperty("complete", true);
  expect(await page.locator('[data-escena="portada"]').boundingBox()).toEqual(escena);
});

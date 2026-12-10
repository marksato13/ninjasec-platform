"""Comprobación manual automatizada del portal sintético servido en loopback."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = "http://127.0.0.1:8947"
PASSWORD = "Alianzas-Local-2026!"
ARTIFACT = Path(os.environ.get("ALIANZAS_QA_OUTPUT", "evidencia-portal")).resolve()


def login(page, email):
    page.get_by_label("Correo", exact=True).fill(email)
    page.get_by_label("Contraseña", exact=True).fill(PASSWORD)
    with page.expect_response(lambda response: response.url == f"{ROOT}/api/v1/auth/login") as result:
        page.get_by_role("button", name="Ingresar", exact=True).click()
    retry_after = result.value.headers.get("retry-after", "sin cabecera")
    assert result.value.status == 200, f"Login HTTP {result.value.status}, Retry-After: {retry_after}"
    expect(page.get_by_role("button", name="Cerrar sesión", exact=True)).to_be_visible()


def project(page, key):
    response = page.goto(f"{ROOT}/alianzas?proyecto={key}")
    assert response is not None
    return response.status


def assert_forbidden(page):
    with page.expect_response(lambda response: response.url == f"{ROOT}/api/v1/alianzas/B") as result:
        assert project(page, "B") == 200
    assert result.value.status == 404
    assert result.value.json() == {"detail": "Proyecto fuera de alcance"}
    expect(page.get_by_role("status").get_by_text("Proyecto no disponible para esta cuenta.", exact=True)).to_be_visible()
    assert "Entrega B" not in page.content()
    assert "48_000" not in page.content()
    assert "480,00" not in page.content()


def run():
    ARTIFACT.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        for width in (390, 1440):
            for theme in ("light", "dark"):
                selected = os.environ.get("ALIANZAS_QA_CASE")
                if selected and selected != f"{width}-{theme}":
                    continue
                ctx = browser.new_context(viewport={"width": width, "height": 900}, color_scheme=theme,
                                          reduced_motion="reduce")
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                try:
                    # La misma pestaña pasa de la identidad amplia a la reducida.
                    project(page, "A")
                    login(page, "wimiline@example.test")
                    assert project(page, "A") == 200
                    expect(page.get_by_text("Anexo privado A", exact=True)).to_be_visible()
                    expect(page.get_by_text("Construcción A", exact=True)).to_be_visible()
                    assert project(page, "B") == 200
                    expect(page.locator("#deliveries").get_by_text("Entrega B", exact=True)).to_be_visible()

                    page.get_by_role("button", name="Cerrar sesión", exact=True).click()
                    project(page, "A")
                    expect(page.get_by_text("Anexo privado A", exact=True)).to_have_count(0)
                    login(page, "qa@example.test")
                    assert project(page, "A") == 200
                    for reload in (False, True):
                        if reload:
                            response = page.reload()
                            assert response is not None and response.status == 200
                        expect(page.get_by_text("Entrega compartida A", exact=True)).to_be_visible()
                        expect(page.get_by_text("Dictamen A", exact=True)).to_be_visible()
                        assert all(secret not in page.content() for secret in ("Anexo privado A", "Construcción A", "900,00"))
                        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                    page.screenshot(path=ARTIFACT / f"qa-proyecto-a-{width}-{theme}.png")
                    assert_forbidden(page)
                    assert not errors, errors
                    print(f"PASS {width} {theme}: ambos perfiles, cambio de sesión, A filtrado tras recarga, B denegado.")
                finally:
                    ctx.close()
        browser.close()


if __name__ == "__main__":
    run()

import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "./portafolio" ? "./portafolio.ts" : specifier, context);
  },
});
const { selectEditorialHighlights } = await import("../src/lib/editorial-highlights.ts");
hooks.deregister();

const item = (id, publicar = true, evidencia = "laboratorio") => ({
  id, publicar, evidencia, titulo: id, resumen: "Resumen ficticio",
  detalle: ["Detalle no proyectado"], documentos: [{ tema: "Fixture" }],
});
const approve = (slug) => ({ slug, approvalRef: "decisión-sintética" });

test("proyecta únicamente slugs autorizados y elegibles, en el orden editorial", () => {
  const catalog = [item("uno"), item("dos"), item("retirado", false), item("futuro", true, "preparacion")];
  const approvals = [approve("dos"), approve("retirado"), approve("desconocido"), approve("uno"),
    approve("uno"), approve("futuro"), approve("../uno")];
  assert.deepEqual(selectEditorialHighlights(catalog, approvals), ["dos", "uno"].map(slug => ({
    slug, title: slug, summary: "Resumen ficticio", evidenceLabel: "Laboratorio propio",
  })));
});

test("una bandera pública no publica sin una autorización editorial documentada", () => {
  assert.deepEqual(selectEditorialHighlights([item("uno")], [{ slug: "uno", approvalRef: " " }]), []);
  assert.deepEqual(selectEditorialHighlights([item("uno")], []), []);
});

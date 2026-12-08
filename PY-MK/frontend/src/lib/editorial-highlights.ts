import { EVIDENCIA_ETIQUETA, proyectosVisibles, type ProyectoPublico } from "./portafolio";

type EditorialApproval = { slug: string; approvalRef: string };

const approvedHighlights: readonly EditorialApproval[] = [];

export function selectEditorialHighlights(
  catalog: readonly ProyectoPublico[],
  approvals: readonly EditorialApproval[],
) {
  const eligible = new Map(catalog.filter(item => item.publicar && item.evidencia !== "preparacion")
    .map(item => [item.id, item]));
  return approvals.flatMap(({ slug, approvalRef }) => {
    if (!approvalRef.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return [];
    const item = eligible.get(slug);
    if (!item) return [];
    eligible.delete(slug);
    return [{ slug, title: item.titulo, summary: item.resumen, evidenceLabel: EVIDENCIA_ETIQUETA[item.evidencia].texto }];
  });
}

export function getEditorialHighlights() {
  return selectEditorialHighlights(proyectosVisibles(), approvedHighlights);
}

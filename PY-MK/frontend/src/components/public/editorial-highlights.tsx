import Link from "next/link";

import { getEditorialHighlights } from "@/lib/editorial-highlights";

export function EditorialHighlights() {
  const highlights = getEditorialHighlights();
  if (highlights.length === 0) return null;

  return (
    <section className="page-stack" aria-labelledby="casos-destacados">
      <h2 id="casos-destacados">Casos destacados</h2>
      <div className="marketing-grid marketing-grid--two">
        {highlights.map(({ slug, title, summary, evidenceLabel }) => (
          <article className="panel" key={slug}>
            <p className="eyebrow">{evidenceLabel}</p>
            <h3><Link href={`/proyectos#${slug}`}>{title}</Link></h3>
            <p>{summary}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

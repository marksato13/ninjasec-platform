// Una página de impresión independiente evita incluir la navegación y el resto del catálogo.
export function printComparison(frame: HTMLIFrameElement, table: HTMLTableElement, differencesOnly: boolean) {
  const page = frame.contentDocument;
  const target = frame.contentWindow;
  if (!page || !target?.print) throw new Error("Impresión no disponible");

  page.documentElement.lang = "es";
  page.title = "Comparación de equipos";
  const style = page.createElement("style");
  style.textContent = `
    @page { size: A4; margin: 14mm; }
    body { margin: 0; font: 10pt/1.35 Arial, sans-serif; color: #0f172a; }
    h1 { font-size: 17pt; margin: 0; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { padding: 5pt; text-align: left; vertical-align: top; border: 1px solid #cbd5e1; overflow-wrap: anywhere; }
    tr { break-inside: avoid; }
    th span { display: block; color: #005b85; font-size: 8pt; }
    thead { display: table-header-group; }
    thead th { color: #005b85; }
    [data-different] th { border-left: 3pt solid #007db8; }
    [data-different] td { font-weight: bold; }
  `;
  const heading = page.createElement("h1");
  heading.textContent = "Comparación de equipos de red";
  const note = page.createElement("p");
  note.textContent = differencesOnly
    ? "Ninja Tech · Solo se muestran las diferencias entre modelos."
    : "Ninja Tech · Las filas con diferencias llevan una línea al margen.";
  page.head.querySelector("style")?.remove();
  page.head.append(style);
  page.body.replaceChildren(heading, note, table.cloneNode(true));
  target.print();
}

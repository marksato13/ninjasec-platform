import { unzipSync } from "fflate";

import { MAX_PROJECT_DOC_BYTES } from "./api/docs-api";

const MAIN_PART = "word/document.xml";
const MAX_XML_BYTES = 2 * 1024 * 1024;
const MAX_PREVIEW_CHARS = 40_000;
const WORD_NAMESPACES = [
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
];

export async function extractDocxText(file: Blob): Promise<{ text: string; truncated: boolean }> {
  if (file.size < 22 || file.size > MAX_PROJECT_DOC_BYTES) throw new Error("Tamaño de DOCX no admitido");

  // Solo se descomprime el cuerpo; nunca se leen relaciones, medios ni objetos.
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: ({ name, size, originalSize }) =>
      name === MAIN_PART && size <= MAX_XML_BYTES && originalSize <= MAX_XML_BYTES,
  });
  const part = parts[MAIN_PART];
  if (!part?.length) throw new Error("No se encontró un cuerpo de Word compatible");

  const source = new TextDecoder("utf-8", { fatal: true }).decode(part);
  if (source.includes("<!DOCTYPE")) throw new Error("El XML de Word contiene una DTD");

  const xml = new DOMParser().parseFromString(source, "application/xml");
  const { localName, namespaceURI } = xml.documentElement;
  if (localName !== "document" || !namespaceURI || !WORD_NAMESPACES.includes(namespaceURI)) {
    throw new Error("El cuerpo de Word no es válido");
  }
  const body = xml.getElementsByTagNameNS(namespaceURI, "body")[0];
  if (!body) throw new Error("No se encontró el cuerpo de Word");

  let text = "";
  const elements = xml.createTreeWalker(body, NodeFilter.SHOW_ELEMENT);
  for (let node = elements.nextNode() as Element | null; node; node = elements.nextNode() as Element | null) {
    if (node.namespaceURI !== namespaceURI) continue;
    if (node.localName === "p" && text) text += "\n";
    else if (node.localName === "t") text += node.textContent ?? "";
    else if (node.localName === "tab") text += "\t";
    else if (node.localName === "br" || node.localName === "cr") text += "\n";

    if (text.length > MAX_PREVIEW_CHARS) return { text: text.slice(0, MAX_PREVIEW_CHARS), truncated: true };
  }
  return { text: text.trim(), truncated: false };
}

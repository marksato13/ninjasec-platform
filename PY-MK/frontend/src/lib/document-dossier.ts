import type { ProjectDocItem } from "./api/docs-api";

type DossierDocument = Pick<ProjectDocItem, "id" | "title" | "file_url" | "file_name" | "github_url" | "version" | "expires_on" | "expired">;

const MAX_DOCUMENTS = 30;
const MAX_BYTES = 50 * 1024 * 1024;

function attachmentName(doc: DossierDocument): string {
  const name = (doc.file_name || doc.title)
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : "";
  const stem = (extension ? name.slice(0, dot) : name).slice(0, 100);
  return `documento-${doc.id}-${stem || "adjunto"}${extension}`;
}

function externalLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    // Los enlaces inválidos quedan fuera del índice.
  }
  return null;
}

export async function buildDocumentDossier(
  docs: DossierDocument[],
  readFile: (id: number) => Promise<Blob>,
): Promise<Blob> {
  if (docs.length === 0) throw new Error("No hay documentos visibles para descargar.");
  if (docs.length > MAX_DOCUMENTS) {
    throw new Error(`El dossier admite hasta ${MAX_DOCUMENTS} documentos. Reduce la selección con los filtros.`);
  }

  const { strToU8, zipSync } = await import("fflate");
  const entries: Record<string, Uint8Array> = {};
  const index = ["Dossier de documentos", ""];
  let totalBytes = 0;

  for (const doc of docs) {
    index.push(doc.title.replace(/\s+/g, " ").trim());
    if (doc.version) index.push(`Versión ${doc.version}`);
    if (doc.expires_on) index.push(`${doc.expired ? "Venció el" : "Vigente hasta el"} ${doc.expires_on}`);
    const link = externalLink(doc.github_url);
    if (doc.file_url) {
      const filename = attachmentName(doc);
      const file = await readFile(doc.id);
      totalBytes += file.size;
      if (totalBytes > MAX_BYTES) {
        throw new Error("El dossier admite hasta 50 MB de archivos. Reduce la selección con los filtros.");
      }
      entries[filename] = new Uint8Array(await file.arrayBuffer());
      index.push(`Archivo: ${filename}`);
    }
    if (link) index.push(`Enlace: ${link}`);
    if (!doc.file_url && !link) index.push("Sin archivo ni enlace disponible.");
    index.push("");
  }

  entries["indice.txt"] = strToU8(index.join("\n"));
  // Conserva los adjuntos tal como llegaron y evita recomprimir PDF o DOCX.
  const archive = zipSync(entries, { level: 0 });
  return new Blob([archive], { type: "application/zip" });
}

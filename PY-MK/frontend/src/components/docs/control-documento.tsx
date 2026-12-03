"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Download, Eye, EyeOff, FileText, Paperclip, Send } from "lucide-react";

import { toggleProjectDoc, updateProjectDoc, type ProjectDocItem } from "@/lib/api";
import { downloadFile } from "@/lib/api/client";
import { DOCX_MIME_TYPE, getProjectDocFile, MAX_PROJECT_DOC_BYTES, projectDocDownloadPath, uploadProjectDocFile } from "@/lib/api/docs-api";
import { confirmAction, notifyError, notifySuccess } from "@/lib/alerts";
import { getDocVisibilityLabel } from "@/lib/role-utils";
import { DecisionDocumento } from "@/components/portal/decision-documento";
import { MarkdownSeguro } from "@/components/ui/markdown-seguro";
import { Modal } from "@/components/ui/modal";

/** Lo que el equipo tiene que escribir antes de publicar un documento generado. */
const PENDIENTE = "[por completar]";

/**
 * Lo que el equipo controla de un documento dentro de su proyecto: su texto,
 * quién lo ve, si está habilitado y qué decidió el cliente.
 *
 * Antes vivía suelto en "Aprobaciones", lejos del proyecto al que pertenece.
 */
export function ControlDocumento({ doc, canUpload, onCambio }: {
  doc: ProjectDocItem;
  canUpload: boolean;
  onCambio: (updated?: ProjectDocItem) => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [texto, setTexto] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [fileError, setFileError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [preview, setPreview] = useState<"loading" | "error" | { text: string; truncated: boolean } | null>(null);
  const previewRequest = useRef(0);
  const fileInputId = useId();
  const aprobado = doc.client_decision === "approved";
  const oculto = doc.status === "draft" || doc.visibility !== "client";
  const hasAttachment = doc.file_url === `/api/v1${projectDocDownloadPath(doc.id)}`;
  const isDocx = doc.file_type === DOCX_MIME_TYPE || /\.docx$/i.test(doc.file_name ?? "");
  const filename = doc.file_name || (isDocx ? `${doc.title}.docx` : doc.title);

  async function attachDocx(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando || !canUpload || doc.file_url || !doc.enabled || aprobado || doc.status === "archived") return;
    const input = event.currentTarget.elements.namedItem("file") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !/\.docx$/i.test(file.name) || !file.size || file.size > MAX_PROJECT_DOC_BYTES) {
      setFileError("Selecciona un archivo .docx no vacío de hasta 10 MB.");
      input.focus();
      return;
    }
    setEnviando(true);
    try {
      const updated = await uploadProjectDocFile(doc.id, file);
      onCambio(updated);
      setAttachOpen(false);
      notifySuccess("DOCX adjuntado");
    } catch (err) {
      notifyError("No se pudo adjuntar el DOCX", err instanceof Error ? err.message : "");
    } finally {
      setEnviando(false);
    }
  }

  async function openPreview() {
    const request = ++previewRequest.current;
    setPreview("loading");
    try {
      const [{ extractDocxText }, file] = await Promise.all([import("@/lib/docx-preview"), getProjectDocFile(doc.id)]);
      const result = await extractDocxText(file);
      if (request === previewRequest.current) setPreview(result);
    } catch {
      if (request === previewRequest.current) setPreview("error");
    }
  }

  async function downloadAttachment() {
    setDownloading(true);
    try {
      await downloadFile(projectDocDownloadPath(doc.id), filename);
    } catch (err) {
      notifyError("No se pudo descargar el archivo", err instanceof Error ? err.message : "");
    } finally {
      setDownloading(false);
    }
  }

  async function hacer(accion: () => Promise<unknown>, error: string, alTerminar?: () => void) {
    setEnviando(true);
    try {
      await accion();
      alTerminar?.();
      onCambio();
    } catch (err) {
      notifyError(error, err instanceof Error ? err.message : "");
    } finally {
      setEnviando(false);
    }
  }

  async function publicar() {
    if (doc.preview_md?.includes(PENDIENTE)) {
      notifyError("Falta completar el documento", `Abre el texto y reemplaza cada ${PENDIENTE}.`);
      return;
    }
    const ok = await confirmAction({
      title: `¿Publicar «${doc.title}»?`,
      text: "El cliente del proyecto podrá verlo y aprobarlo en su portal.",
      confirmText: "Publicar",
    });
    if (!ok) return;
    await hacer(() => updateProjectDoc(doc.id, { status: "active", visibility: "client" }),
      "No se pudo publicar el documento", () => notifySuccess("Documento publicado"));
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span className="badge badge-info">{getDocVisibilityLabel(doc.visibility)}</span>
        {!doc.enabled && <span className="badge badge-rejected">Deshabilitado</span>}
      </div>
      <DecisionDocumento doc={doc} esCliente={false} onDecidido={onCambio} />
      {hasAttachment ? <p className="muted-small break-words">Adjunto: {filename}</p> : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {canUpload && !doc.file_url && doc.enabled && !aprobado && doc.status !== "archived" ? (
          <button className="button button-secondary button-sm" type="button" disabled={enviando}
            onClick={() => { setFileError(""); setAttachOpen(true); }} style={{ gap: 5 }}>
            <Paperclip size={13} aria-hidden="true" /> Adjuntar DOCX
          </button>
        ) : null}
        {hasAttachment && isDocx ? (
          <button className="button button-secondary button-sm" type="button" onClick={openPreview} style={{ gap: 5 }}>
            <FileText size={13} aria-hidden="true" /> Vista previa DOCX
          </button>
        ) : null}
        {hasAttachment ? (
          <button className="button button-secondary button-sm" type="button" disabled={downloading}
            onClick={downloadAttachment} style={{ gap: 5 }}>
            <Download size={13} aria-hidden="true" /> {downloading ? "Descargando…" : "Descargar original"}
          </button>
        ) : null}
        {doc.preview_md ? (
          <button className="button button-secondary button-sm" type="button" onClick={() => setTexto(doc.preview_md ?? "")} style={{ gap: 5 }}>
            <FileText size={13} aria-hidden="true" /> {aprobado ? "Ver texto" : "Ver y editar texto"}
          </button>
        ) : null}
        {doc.enabled && oculto && doc.status !== "archived" ? (
          <button className="button button-primary button-sm" type="button" disabled={enviando} onClick={publicar} style={{ gap: 5 }}>
            <Send size={13} aria-hidden="true" /> Publicar al cliente
          </button>
        ) : null}
        <button className="button button-ghost button-sm" type="button" disabled={enviando}
          onClick={() => hacer(() => toggleProjectDoc(doc.id, !doc.enabled), "No se pudo cambiar el documento")} style={{ gap: 5 }}>
          {doc.enabled ? <><EyeOff size={13} aria-hidden="true" /> Deshabilitar</> : <><Eye size={13} aria-hidden="true" /> Habilitar</>}
        </button>
      </div>

      <Modal isOpen={attachOpen} title="Adjuntar DOCX" onClose={() => { if (!enviando) setAttachOpen(false); }}>
        <form className="entity-form" onSubmit={attachDocx}>
          <div className="grid min-w-0 gap-1">
            <label htmlFor={fileInputId}>Archivo de Word</label>
            <p className="muted-small" id={`${fileInputId}-hint`}>
              Formato .docx, máximo 10 MB.{!oculto ? " El adjunto quedará visible para el cliente." : ""}
            </p>
            <input id={fileInputId} name="file" type="file" accept={`.docx,${DOCX_MIME_TYPE}`} required
              className="w-full min-w-0" disabled={enviando} onChange={() => setFileError("")}
              aria-invalid={fileError ? true : undefined} aria-describedby={`${fileInputId}-hint ${fileInputId}-error`} />
            <p id={`${fileInputId}-error`} className="form-error" aria-live="polite">{fileError}</p>
          </div>
          <button className="button button-primary" type="submit" disabled={enviando}>
            {enviando ? "Adjuntando…" : "Adjuntar archivo"}
          </button>
        </form>
      </Modal>

      <Modal isOpen={preview !== null} title="Vista previa DOCX" focusTitle footer={
        <button className="button button-secondary" type="button" disabled={downloading} onClick={downloadAttachment}>
          {downloading ? "Descargando…" : "Descargar original"}
        </button>
      } onClose={() => {
        previewRequest.current++;
        setPreview(null);
      }}>
        <p className="muted-small break-words">{filename} · Solo texto, sin formato ni imágenes.</p>
        {preview === "loading" ? <p>Preparando vista previa…</p> : null}
        <p className="form-error" aria-live="polite">
          {preview === "error" ? "No se pudo mostrar la vista previa. Puedes descargar el archivo original." : ""}
        </p>
        {preview && typeof preview === "object" ? (
          <>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{preview.text || "El documento no contiene texto para mostrar."}</p>
            {preview.truncated ? <p className="muted-small">Vista previa parcial. Descarga el original para ver el documento completo.</p> : null}
          </>
        ) : null}
      </Modal>

      <Modal isOpen={texto !== null} title={doc.title} onClose={() => setTexto(null)}>
        {aprobado ? <MarkdownSeguro markdown={texto ?? ""} /> : (
          <form className="entity-form" onSubmit={(e) => {
            e.preventDefault();
            void hacer(() => updateProjectDoc(doc.id, { preview_md: texto }), "No se pudo guardar el texto", () => {
              notifySuccess("Texto guardado");
              setTexto(null);
            });
          }}>
            <label style={{ display: "grid", gap: 4, minWidth: 0 }}>
              <span className="muted-small">
                Texto del documento{doc.client_decision === "changes_requested" ? ". Al guardar, el cliente tendrá que revisarlo otra vez" : ""}
              </span>
              <textarea value={texto ?? ""} onChange={(e) => setTexto(e.target.value)} rows={18} maxLength={4000} required />
            </label>
            <button className="button button-primary" type="submit" disabled={enviando || !texto?.trim() || texto === doc.preview_md}>
              Guardar texto
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}

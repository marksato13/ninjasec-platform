"use client";

import { useState } from "react";
import { Eye, EyeOff, FileText, Send } from "lucide-react";

import { toggleProjectDoc, updateProjectDoc, type ProjectDocItem } from "@/lib/api";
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
export function ControlDocumento({ doc, onCambio }: { doc: ProjectDocItem; onCambio: () => void }) {
  const [enviando, setEnviando] = useState(false);
  const [texto, setTexto] = useState<string | null>(null);
  const aprobado = doc.client_decision === "approved";
  const oculto = doc.status === "draft" || doc.visibility !== "client";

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
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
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

"use client";

import { History, Paperclip, RotateCcw } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { confirmAction, notifyError, notifySuccess } from "@/lib/alerts";
import { listDocumentVersions, restoreDocumentVersion, type ProjectDocItem } from "@/lib/api/docs-api";
import { ApiError } from "@/lib/session-expired";
import { QK } from "@/lib/query-keys";
import { Modal } from "@/components/ui/modal";
import { dateLabel, DocumentValidity } from "./document-validity";

const stamp = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima",
});

type Props = {
  doc: ProjectDocItem;
  writable: boolean;
  onClose: () => void;
  onChange: (updated?: ProjectDocItem) => void;
};

// Se monta solo al abrir el historial y se descarta al cerrar o perder acceso.
export function DocumentHistory({ doc, writable, onClose, onChange }: Props) {
  const history = useQuery({
    queryKey: QK.documentVersions(doc.id, doc.version),
    queryFn: ({ signal }) => listDocumentVersions(doc.id, signal),
    enabled: doc.can_restore,
    retry: false,
    gcTime: 0,
  });
  const restore = useMutation({
    mutationFn: (version: number) => restoreDocumentVersion(doc.id, version, doc.version),
    onSuccess: updated => {
      onClose();
      onChange(updated);
      notifySuccess(`Versión ${updated.version} guardada como borrador interno`);
    },
    onError: error => {
      if (error instanceof ApiError && [403, 404, 409].includes(error.status)) {
        onClose();
        onChange();
      }
      notifyError("No se pudo restaurar el documento", error.message);
    },
  });

  if (!doc.can_restore) return null;

  async function confirmRestore(version: number) {
    if (!writable || restore.isPending || !history.isSuccess) return;
    const ok = await confirmAction({
      title: `¿Restaurar la versión ${version}?`,
      text: "La versión actual quedará en el historial. Crearás un borrador interno sin aprobaciones. El cliente dejará de ver el documento hasta que vuelvas a publicarlo.",
      confirmText: "Restaurar como borrador",
    });
    if (ok) restore.mutate(version);
  }

  return (
    <Modal isOpen title="Historial de versiones" focusTitle onClose={() => { if (!restore.isPending) onClose(); }}>
      <div className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
        <div className="grid gap-1">
          <strong>{doc.title}</strong>
          <DocumentValidity doc={doc} />
        </div>
        {history.isPending ? <p role="status">Cargando versiones…</p>
          : history.isError ? (
            <div className="grid justify-items-start gap-2" role="alert">
              <p>No se pudo consultar el historial.</p>
              <button type="button" className="button button-secondary" onClick={() => void history.refetch()}>Reintentar</button>
            </div>
          ) : history.data.length === 0 ? (
            <p className="muted-small">Este documento aún no tiene versiones anteriores.</p>
          ) : (
            <>
              <p className="muted-small">Versiones anteriores en hora de Lima. Abre una para revisar su contenido.</p>
              <ol className="ml-2 border-l border-[var(--line)] pl-5">
                {history.data.map(previous => (
                  <li key={previous.id} className="relative grid min-w-0 gap-2 pb-5 last:pb-0">
                    <History size={17} className="absolute -left-[29px] top-0.5 text-[var(--primary)]" aria-hidden="true" />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <strong>Versión {previous.version}</strong>
                      <time className="muted-small" dateTime={previous.created_at}>{stamp.format(new Date(previous.created_at))}</time>
                    </div>
                    <details>
                      <summary className="cursor-pointer py-2 text-sm font-semibold">{previous.title}</summary>
                      <div className="grid gap-2 text-sm">
                        {previous.summary && <p>{previous.summary}</p>}
                        <p>{previous.expires_on ? `Vencimiento el ${dateLabel(previous.expires_on)}` : "Sin vencimiento"}</p>
                        {previous.file_name && <p><Paperclip size={14} className="mr-1 inline" aria-hidden="true" />{previous.file_name}</p>}
                        {previous.preview_md && <p className="whitespace-pre-wrap leading-relaxed">{previous.preview_md}</p>}
                      </div>
                    </details>
                    {writable && (
                      <button type="button" className="button button-secondary min-h-11 justify-self-start"
                        disabled={restore.isPending} onClick={() => void confirmRestore(previous.version)}>
                        <RotateCcw size={15} aria-hidden="true" />
                        {restore.isPending && restore.variables === previous.version ? "Restaurando…" : `Restaurar versión ${previous.version}`}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
      </div>
    </Modal>
  );
}

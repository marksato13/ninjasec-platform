"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { downloadOrderTemplate, importOrders, workbookIssue, type OrderReport } from "@/lib/api/work-order-import";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";

import { correctionLines, downloadCorrections } from "./import-corrections";
import styles from "./import-dialog.module.css";

const labels = {
  ready: "Listas", imported: "Importadas", duplicate: "Ya registradas", conflict: "Con diferencias", invalid: "Por corregir",
};
const rowLabel = {
  ready: "Lista", imported: "Importada", duplicate: "Ya registrada", conflict: "Con diferencias", invalid: "Por corregir",
};
const statuses = Object.keys(labels) as (keyof typeof labels)[];

export function ImportSummary({ report, done }: { report: OrderReport; done: boolean }) {
  const [filter, setFilter] = useState("");
  const descriptionId = useId();
  const [downloadFailed, setDownloadFailed] = useState(false);
  const corrections = correctionLines(report.rows);

  function saveCorrections() {
    try {
      downloadCorrections(corrections);
      setDownloadFailed(false);
    } catch {
      setDownloadFailed(true);
    }
  }
  const visible = report.rows.filter(row => !filter || row.status === filter);
  return (
    <section className={styles.report} aria-label="Conciliación de órdenes">
      <strong role="status">
        {done ? `Importación terminada. Filas importadas: ${report.imported} de ${report.rows.length}.`
          : report.ready ? `${report.ready} de ${report.rows.length} filas listas para importar.`
            : "No hay filas listas para importar. Puedes volver a revisar este archivo o elegir otro."}
      </strong>
      {corrections.length > 0 && (
        <div className={styles.source}>
          <p id={descriptionId} className={styles.note}>
            El TXT incluye solo la fila, el estado y el motivo de cada incidencia, sin aplicar filtros.
          </p>
          <Button variant="secondary" aria-describedby={descriptionId} onClick={saveCorrections}>
            <Download size={16} aria-hidden="true" /> Descargar incidencias ({corrections.length})
          </Button>
          {downloadFailed && (
            <span className="form-error" role="alert">No pudimos generar el TXT. Vuelve a intentar la descarga.</span>
          )}
        </div>
      )}
      <div className={styles.filters} role="group" aria-label="Filtrar resultado">
        <button type="button" aria-pressed={!filter} onClick={() => setFilter("")}>Todas ({report.rows.length})</button>
        {statuses.map(status => {
          const count = report.rows.filter(row => row.status === status).length;
          return count ? (
            <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>
              {labels[status]} ({count})
            </button>
          ) : null;
        })}
      </div>
      {visible.length > 0 && (
        <div className={styles.viewport} role="region" aria-label="Detalle por fila" tabIndex={0}>
          <table className={styles.table} aria-label="Resultado de la conciliación">
            <thead>
              <tr><th scope="col">Fila</th><th scope="col">Orden y cotización</th><th scope="col">RUC</th>
                <th scope="col">Importe</th><th scope="col">Resultado</th></tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.row}>
                  <th scope="row">{row.row}</th>
                  <td><strong>{row.number || "—"}</strong><br />{row.quote || "—"}</td>
                  <td>{row.tax_id || "—"}</td>
                  <td>{row.currency} {row.amount ?? "—"}</td>
                  <td><strong data-status={row.status}>{rowLabel[row.status]}</strong><br />{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function ImportDialog({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const download = useMutation({ mutationFn: downloadOrderTemplate, retry: false });
  const upload = useMutation({
    mutationFn: importOrders,
    gcTime: 0,
    retry: false,
    onSettled: async (_, __, { preview }) => {
      if (!preview) return;
      // Si se interrumpe la respuesta, el servidor ya podría haber confirmado la operación.
      await Promise.all([QK.workOrders(), QK.workRequests(), QK.quotes(), QK.allAlerts()]
        .map(queryKey => client.invalidateQueries({ queryKey })));
    },
  });
  const issue = file && workbookIssue(file);
  const busy = upload.isPending;
  const report = upload.isSuccess && upload.variables.file === file ? upload.data : undefined;
  const done = !!report && !!upload.variables?.preview;
  const issueCode = upload.error instanceof ApiError && upload.error.status;
  const detail = upload.error?.message;
  const ready = !!report && !done && report.ready > 0;
  const error = issueCode === 409 ? "Cambió el archivo o la información de las órdenes. Vuelve a revisar antes de confirmar."
    : issueCode === 413 ? "El archivo supera los 2 MB."
    : issueCode === 422 && detail && !detail.includes("[object Object]") ? detail
    : upload.variables?.preview ? "No pudimos verificar la importación. Revisa el archivo de nuevo para comprobar qué filas siguen pendientes."
      : "No pudimos revisar el Excel. Comprueba que coincida con la plantilla y vuelve a intentarlo.";

  function submit() {
    if (!file || busy || issue || done || (ready && !reviewed)) return;
    setReviewed(false);
    upload.mutate({ file, preview: ready ? report : undefined });
  }

  return (
    <Modal isOpen size="detail" title="Importar órdenes desde Excel" focusTitle
      onClose={() => { if (!busy) onClose(); }}
      footer={(
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>{done ? "Cerrar" : "Cancelar"}</Button>
          {!done && (
            <Button disabled={!file || !!issue || (ready && !reviewed)} loading={busy} onClick={submit}>
              {busy ? upload.variables?.preview ? "Importando…" : "Revisando…"
                : ready ? "Confirmar importación" : report || upload.isError ? "Volver a revisar" : "Revisar archivo"}
            </Button>
          )}
        </>
      )}>
      {!done && (
        <>
          <div className={styles.source}>
            <p>Hoja «Origen» con las columnas N.º de orden, Cotización, RUC, Moneda e Importe. Máximo 200 filas y 2 MB.</p>
            <Button variant="secondary" loading={download.isPending} onClick={() => download.mutate()}>
              <Download size={16} aria-hidden="true" /> Descargar plantilla
            </Button>
          </div>
          {download.isError && <span role="alert" className="form-error">No pudimos descargar la plantilla. Inténtalo de nuevo.</span>}
          <label className="form-field">
            Libro de Excel (.xlsx)
            <input className={styles.file} type="file" accept=".xlsx" disabled={busy} aria-invalid={!!issue}
              onChange={event => {
                setFile(event.target.files?.[0] ?? null);
                setReviewed(false);
                upload.reset();
              }} />
          </label>
          {issue && <span className="form-error" role="alert">{issue}</span>}
          {upload.isError && <span className="form-error" role="alert">{error}</span>}
          <p className={styles.note}>
            Reserva los códigos OT- de seis o más cifras para la numeración interna. Solo se admiten cotizaciones ya aprobadas. Si existe una orden sin referencia de origen, se vincula su número
            histórico y se conservan el número y el estado del sistema. Si falta la orden, se recupera sin responsable.
            Esta importación no aprueba cotizaciones, no asigna técnicos ni envía avisos.
          </p>
        </>
      )}
      {report && <ImportSummary key={done ? "confirmed" : "preview"} report={report} done={done} />}
      {ready && (
        <label className={styles.review}>
          <input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />
          Revisé el resumen y quiero importar todas las filas listas ({report.ready}), incluso si filtré el detalle.
        </label>
      )}
    </Modal>
  );
}

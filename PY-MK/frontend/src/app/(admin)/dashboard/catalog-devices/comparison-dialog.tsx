import { useRef, useState } from "react";
import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { CatalogDeviceItem } from "@/lib/api/catalog-devices";

import { comparisonRows } from "./comparison";
import { printComparison } from "./print-comparison";
import styles from "./comparison.module.css";

export function ComparisonDialog({ models, onClose }: { models: CatalogDeviceItem[]; onClose: () => void }) {
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [printFailed, setPrintFailed] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const rows = comparisonRows(models);
  const differences = rows.filter(row => row.different);
  const filtered = onlyDifferences && differences.length > 0;

  function print() {
    if (!frame.current || !table.current) return;
    try {
      printComparison(frame.current, table.current, filtered);
      setPrintFailed(false);
    } catch {
      setPrintFailed(true);
    }
  }

  return (
    <Modal isOpen title="Comparar equipos de red" size="detail" focusTitle onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Volver al catálogo</Button>
          <Button onClick={print}><Printer size={16} aria-hidden="true" /> Imprimir o guardar PDF</Button>
        </>
      )}>
      <div className={styles.toolbar}>
        <strong role="status">
          {differences.length
            ? `${differences.length} de ${rows.length} características difieren`
            : "Las características registradas coinciden."}
        </strong>
        <label className="checkbox-row">
          <input type="checkbox" checked={filtered} disabled={!differences.length}
            onChange={event => setOnlyDifferences(event.target.checked)} />
          Solo diferencias
        </label>
      </div>
      <div className={styles.viewport} tabIndex={0} role="region" aria-label="Comparación desplazable de modelos">
        <table className={styles.table} ref={table} aria-label="Especificaciones por modelo">
          <thead>
            <tr>
              <th scope="col">Característica</th>
              {models.map(model => (
                <th key={model.id} scope="col">{model.brand} {model.model}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(filtered ? differences : rows).map(row => (
              <tr key={row.label} data-different={row.different || undefined}>
                <th scope="row">{row.label}{row.different && <span className={styles.marker}>Difiere</span>}</th>
                {row.values.map((value, index) => (
                  <td key={models[index].id}>{value || <span className="muted-small">Sin dato</span>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        Para descargar la tabla visible, elige «Guardar como PDF» en la ventana de impresión.
      </p>
      {printFailed && <p className="form-error" role="alert">No se pudo abrir la impresión. Vuelve a intentarlo.</p>}
      <iframe className={styles.printFrame} ref={frame} title="Impresión de la comparación" tabIndex={-1} aria-hidden="true" />
    </Modal>
  );
}

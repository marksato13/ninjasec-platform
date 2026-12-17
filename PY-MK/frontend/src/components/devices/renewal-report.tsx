"use client";

import { useQuery, type QueryStatus } from "@tanstack/react-query";
import { CalendarClock, Download } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { notifyError } from "@/lib/alerts";
import type { DashboardClient } from "@/lib/api/clients";
import { getDeviceRenewal } from "@/lib/api/device-renewal";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { QK } from "@/lib/query-keys";
import { renewalSummary, saveReport, statusLabels } from "./renewal";
import styles from "./renewal.module.css";

type Props = {
  viewerId: number;
  initialClientId: string;
  clients: Pick<DashboardClient, "id" | "company_name">[];
  clientsStatus: QueryStatus;
  retryClients: () => void;
};

function CalendarDay({ date }: { date: string }) {
  return <time dateTime={date}>{date.split("-").reverse().join("/")}</time>;
}

function Report({ viewerId, clientId }: { viewerId: number; clientId: number }) {
  const content = useRef<HTMLElement>(null);
  const query = useQuery({
    queryKey: QK.deviceRenewal(viewerId, clientId),
    queryFn: () => getDeviceRenewal(clientId),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });

  if (query.isPending || query.isFetching) return <Skeleton label="Cargando informe de renovación" />;
  if (query.isError || query.data.client_id !== clientId) return (
    <div role="alert" className="panel-actions items-center">
      No se pudo cargar el informe para este cliente.
      <Button variant="secondary" onClick={() => void query.refetch()}>Reintentar</Button>
    </div>
  );

  const report = query.data;
  const { rows, totals } = renewalSummary(report.items);

  function download() {
    if (!content.current) return;
    try {
      saveReport(content.current, clientId, report.as_of);
    } catch {
      void notifyError("No se pudo guardar el informe", "Vuelve a intentarlo desde el navegador.");
    }
  }

  return (
    <>
      <div className="panel-actions items-center justify-between">
        <span className="muted-small" role="status">
          El informe incluye todos los equipos del cliente, sin los filtros de la lista.
        </span>
        <Button onClick={download}><Download aria-hidden="true" />Guardar informe HTML</Button>
      </div>
      <article className={styles.report} ref={content}>
        <header>
          <h4>{report.client_name}</h4>
          <p>Inventario al <CalendarDay date={report.as_of} /> con {rows.length} {rows.length === 1 ? "equipo" : "equipos"}.
            {" "}Los seis meses incluyen el <CalendarDay date={report.horizon} />.</p>
        </header>
        {rows.length === 0 ? <p role="status">No hay equipos en el inventario de este cliente.</p> : (
          <>
            <dl>
              {totals.map(({ status, count }) => (
                <div key={status} data-status={status}>
                  <dt>{statusLabels[status]}</dt><dd>{count}</dd>
                </div>
              ))}
            </dl>
            <table aria-label="Fin de vida por equipo">
              <thead><tr>
                <th scope="col">Equipo</th>
                <th scope="col">Estado</th>
                <th scope="col">Fin de vida</th>
                <th scope="col">Aviso del fabricante</th>
              </tr></thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id}>
                    <th scope="row">
                      {row.hostname}
                      <div>{row.model}</div>
                      <div>{row.identification}</div>
                    </th>
                    <td data-label="Estado" data-status={row.status}>{statusLabels[row.status]}</td>
                    <td data-label="Fin de vida">{row.date ? <CalendarDay date={row.date} /> : "Por verificar"}</td>
                    <td data-label="Aviso del fabricante">
                      {row.notice ? <a href={row.notice.href} target="_blank" rel="noopener noreferrer"
                        aria-label={`Aviso de ${row.hostname} en ${row.notice.hostname}, se abre en otra pestaña`}>
                        {row.notice.hostname}
                      </a> : "Sin aviso"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </article>
    </>
  );
}

function ReportDialog({ viewerId, initialClientId, clients, clientsStatus, retryClients, onClose }: Props & { onClose: () => void }) {
  const [selection, setSelection] = useState(initialClientId);
  const client = clients.find(item => String(item.id) === selection);
  return (
    <Modal isOpen size="detail" title="Informe de renovación" focusTitle onClose={onClose}>
      {clientsStatus === "pending" ? <Skeleton label="Cargando clientes" /> : clientsStatus === "error" ? (
        <div role="alert" className="panel-actions items-center">
          No se pudieron cargar los clientes.
          <Button variant="secondary" onClick={retryClients}>Reintentar</Button>
        </div>
      ) : !clients.length ? <p role="status">No hay clientes disponibles.</p> : (
        <>
          <label className="form-field">Cliente
            <select className="input" value={client?.id ?? ""} onChange={event => setSelection(event.target.value)}>
              <option value="">Selecciona un cliente</option>
              {clients.map(item => <option key={item.id} value={item.id}>{item.company_name}</option>)}
            </select>
          </label>
          {client ? <Report key={client.id} clientId={client.id} viewerId={viewerId} />
            : <p className="muted-small">Elige un cliente para revisar el fin de vida de sus equipos.</p>}
        </>
      )}
    </Modal>
  );
}

export function RenewalReport(props: Props) {
  const { nivelDeRuta, cargado } = useMiAcceso();
  const [open, setOpen] = useState(false);
  const allowed = ["/dashboard/devices", "/dashboard/catalog-devices"].every(route => {
    const level = nivelDeRuta(route);
    return level === "read" || level === "write";
  });
  if (!cargado || !allowed || !props.viewerId) return null;

  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CalendarClock aria-hidden="true" />Informe de renovación
      </Button>
      {open && <ReportDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

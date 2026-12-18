import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getIncidentEvidence } from "@/lib/api/compliance";
import { getTicketStatusLabel } from "@/lib/labels";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import styles from "./compliance.module.css";

const limaTime = new Intl.DateTimeFormat("es-PE", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  timeZone: "America/Lima", hourCycle: "h23",
});

function LocalTime({ date }: { date: string }) {
  return <time dateTime={date}>{limaTime.format(new Date(date))}</time>;
}

export function IncidentEvidence({ viewerId, clientId }: { viewerId: number; clientId: number }) {
  const query = useQuery({
    queryKey: QK.incidentEvidence(viewerId, clientId),
    queryFn: () => getIncidentEvidence(clientId),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });
  if (query.isPending || query.isFetching) {
    return <p className={styles.evidence} role="status">Consultando tickets de seguridad…</p>;
  }
  if (query.isError || query.data.client_id !== clientId) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div role="alert" className={styles.evidence}>
        {denied ? "No tienes acceso a la evidencia de tickets de seguridad."
          : "No se pudieron consultar los tickets de seguridad de este cliente."}
        <Button variant="secondary" onClick={() => void query.refetch()}>Reintentar</Button>
      </div>
    );
  }

  const { total, with_attention: attended, items } = query.data;
  return (
    <section className={styles.evidence} aria-label="Evidencia de A.5.24">
      <header>
        <h5>Tickets de seguridad</h5>
        <Button variant="link" onClick={() => void query.refetch()}>Actualizar evidencia</Button>
      </header>
      {!total ? <p role="status">No hay tickets de seguridad para este cliente.</p> : (
        <>
          <p>La primera atención registrada corresponde al primer cambio de «Abierto» o «Pendiente» a «En progreso» realizado por el equipo.</p>
          <dl className={styles.coverage}>
            <div><dt>Tickets</dt><dd>{total}</dd></div>
            <div><dt>Con atención registrada</dt><dd>{attended}</dd></div>
            <div><dt>Sin atención registrada</dt><dd>{total - attended}</dd></div>
          </dl>
          <div className={styles.evidenceTable} tabIndex={0} role="region" aria-label="Detalle de tickets de seguridad">
            <table>
              <caption>
                {items.length < total && `Se muestran los ${items.length} tickets más recientes de un total de ${total}. `}
                Fechas y horas de Lima.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Ticket</th>
                  <th scope="col">Apertura</th>
                  <th scope="col">Primera atención registrada</th>
                  <th scope="col">Tiempo transcurrido</th>
                </tr>
              </thead>
              <tbody>
                {items.map(ticket => (
                  <tr key={ticket.ticket_id}>
                    <th scope="row">#{ticket.ticket_id} · {getTicketStatusLabel(ticket.status)}</th>
                    <td data-label="Apertura"><LocalTime date={ticket.opened_at} /></td>
                    <td data-label="Primera atención registrada">
                      {ticket.first_attention_at ? <LocalTime date={ticket.first_attention_at} /> : "Sin registro"}
                    </td>
                    <td data-label="Tiempo transcurrido">
                      {ticket.attention_minutes === null ? "—" : ticket.attention_minutes === 0
                        ? "Menos de 1 min" : `${ticket.attention_minutes.toLocaleString("es-PE")} min`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="muted-small">La evidencia de tickets no modifica el cumplimiento declarado.</p>
    </section>
  );
}

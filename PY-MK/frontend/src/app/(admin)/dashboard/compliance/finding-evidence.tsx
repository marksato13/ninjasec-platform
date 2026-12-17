import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getFindingEvidence } from "@/lib/api/compliance";
import { getSeverityLabel } from "@/lib/labels";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import styles from "./compliance.module.css";

const severities = ["critical", "high", "medium", "low", "info"] as const;

export function FindingEvidence({ viewerId, clientId }: { viewerId: number; clientId: number }) {
  const query = useQuery({
    queryKey: QK.findingEvidence(viewerId, clientId),
    queryFn: () => getFindingEvidence(clientId),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });
  if (query.isPending || query.isFetching) {
    return <p className={styles.evidence} role="status">Consultando las revisiones de seguridad…</p>;
  }
  if (query.isError || query.data.client_id !== clientId) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div role="alert" className={styles.evidence}>
        {denied ? "No tienes acceso a la evidencia de revisiones."
          : "No se pudieron consultar las revisiones de seguridad de este cliente."}
        <Button variant="secondary" onClick={() => void query.refetch()}>Reintentar</Button>
      </div>
    );
  }

  const { review_count: reviews, total, distribution } = query.data;
  return (
    <section className={styles.evidence} aria-label="Evidencia de A.8.8">
      <header>
        <h5>Hallazgos abiertos por severidad</h5>
        <Button variant="link" onClick={() => void query.refetch()}>Actualizar evidencia</Button>
      </header>
      {reviews === 0 ? <p role="status">No hay revisiones de seguridad registradas para este cliente.</p> : (
        <>
          <dl className={styles.coverage}>
            <div><dt>Revisiones</dt><dd>{reviews}</dd></div>
            <div><dt>Hallazgos abiertos</dt><dd>{total}</dd></div>
          </dl>
          {total === 0 ? <p role="status">Las revisiones de este cliente no tienen hallazgos abiertos.</p> : (
            <dl className={styles.distribution} aria-label="Severidad de los hallazgos abiertos">
              {severities.map(severity => (
                <div key={severity} data-severity={severity}>
                  <dt>{getSeverityLabel(severity)}</dt>
                  <dd>
                    <span aria-hidden style={{ width: `${100 * distribution[severity] / total}%` }} />
                    {distribution[severity]}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p className="muted-small">Solo se cuentan los hallazgos en estado «Abierto». Se excluyen los que están en progreso, resueltos o aceptados.</p>
        </>
      )}
      <p className="muted-small">La evidencia de revisiones no modifica el cumplimiento declarado.</p>
    </section>
  );
}

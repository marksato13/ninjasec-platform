import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getConfigurationEvidence } from "@/lib/api/compliance";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import styles from "./compliance.module.css";

export function ConfigurationEvidence({ viewerId, clientId }: { viewerId: number; clientId: number }) {
  const query = useQuery({
    queryKey: QK.configurationEvidence(viewerId, clientId),
    queryFn: () => getConfigurationEvidence(clientId),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });
  if (query.isPending || query.isFetching) {
    return <p className={styles.evidence} role="status">Consultando las configuraciones guardadas…</p>;
  }
  if (query.isError || query.data.client_id !== clientId) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div role="alert" className={styles.evidence}>
        {denied ? "No tienes acceso a la evidencia de configuraciones."
          : "No se pudieron consultar las configuraciones de este cliente."}
        <Button variant="secondary" onClick={() => void query.refetch()}>Reintentar</Button>
      </div>
    );
  }

  const data = query.data;
  return (
    <section className={styles.evidence} aria-label="Evidencia de A.8.9">
      <header>
        <h5>Configuraciones de Cisco IOS</h5>
        <Button variant="link" onClick={() => void query.refetch()}>Actualizar evidencia</Button>
      </header>
      {data.total_devices === 0 ? <p role="status">No hay equipos activos visibles para este cliente.</p> : (
        <>
          <dl className={styles.coverage} aria-label="Cobertura de configuraciones">
            <div><dt>Equipos activos</dt><dd>{data.total_devices}</dd></div>
            <div><dt>Con configuración</dt><dd>{data.with_configuration}</dd></div>
            <div><dt>Sin configuración</dt><dd>{data.total_devices - data.with_configuration}</dd></div>
          </dl>
          {data.with_configuration === 0 ? <p role="status">No hay configuraciones guardadas.</p> : (
            <>
              <dl className={styles.coverage} aria-label="Última configuración por equipo">
                <div><dt>Última versión válida</dt><dd>{data.with_valid_latest}</dd></div>
                <div><dt>Última versión inválida</dt><dd>{data.invalid_latest}</dd></div>
              </dl>
              {data.invalid_latest > 0 && (
                <p>Una versión sin interfaces, VLAN ni rutas reconocidas se considera inválida.</p>
              )}
              {data.comparable === 0 ? <p role="status">Ningún equipo tiene dos versiones comparables.</p> : (
                <dl className={styles.coverage} aria-label="Comparación por equipo">
                  <div><dt>Equipos comparables</dt><dd>{data.comparable}</dd></div>
                  <div><dt>Con cambios</dt><dd>{data.changed}</dd></div>
                  <div><dt>Sin cambios</dt><dd>{data.comparable - data.changed}</dd></div>
                </dl>
              )}
            </>
          )}
        </>
      )}
      <p className="muted-small">
        Se comparan las dos últimas configuraciones guardadas de cada equipo solo si ambas son válidas.
        El análisis considera las interfaces, VLAN y rutas estáticas reconocidas y omite las advertencias.
      </p>
      <p className="muted-small">
        Las versiones guardadas pueden diferir de la configuración actual del equipo.
        Esta evidencia no modifica el cumplimiento declarado.
      </p>
    </section>
  );
}

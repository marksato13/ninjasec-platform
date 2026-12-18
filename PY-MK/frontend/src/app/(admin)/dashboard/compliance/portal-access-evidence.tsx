import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getPortalAccessEvidence } from "@/lib/api/compliance";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import styles from "./compliance.module.css";

type PortalAccessProps = {
  code: "A.5.15" | "A.5.16";
  viewerId: number;
  clientId: number;
};

export function PortalAccessEvidence({ code, viewerId, clientId }: PortalAccessProps) {
  const query = useQuery({
    queryKey: QK.portalAccessEvidence(viewerId, clientId),
    queryFn: () => getPortalAccessEvidence(clientId),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });
  if (query.isPending || query.isFetching) {
    return <p className={styles.evidence} role="status">Consultando los vínculos con el portal…</p>;
  }
  if (query.isError || query.data.client_id !== clientId) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div role="alert" className={styles.evidence}>
        {denied ? "No tienes permiso para consultar la evidencia de acceso al portal."
          : "No se pudieron consultar los vínculos del cliente con el portal."}
        <Button variant="secondary" onClick={() => void query.refetch()}>Reintentar</Button>
      </div>
    );
  }

  const { linked_profiles, enabled_accounts, disabled_accounts, events } = query.data;
  return (
    <section className={styles.evidence} aria-label={`Evidencia de ${code}`}>
      <header>
        <h5>Cuentas del portal vinculadas al cliente</h5>
        <Button variant="link" onClick={() => void query.refetch()}>Actualizar evidencia</Button>
      </header>
      {linked_profiles === 0 ? <p role="status">Actualmente no hay perfiles vinculados a este cliente.</p> : (
        <dl className={styles.coverage} aria-label="Estado actual de las cuentas vinculadas">
          <div><dt>Perfiles vinculados</dt><dd>{linked_profiles}</dd></div>
          <div><dt>Cuentas habilitadas</dt><dd>{enabled_accounts}</dd></div>
          <div><dt>Cuentas deshabilitadas</dt><dd>{disabled_accounts}</dd></div>
        </dl>
      )}
      {code === "A.5.15" ? (
        <p>Esta vista parcial excluye la matriz interna de roles y permisos. Una cuenta habilitada no acredita acceso a funciones específicas del portal.</p>
      ) : (
        <>
          <p><strong>Historial de vínculos con el cliente</strong></p>
          {events === null ? (
            <p role="status">Sin acceso completo a Auditoría, no se pueden consultar las concesiones ni los retiros.</p>
          ) : (
            <dl className={styles.coverage} aria-label="Movimientos del vínculo registrados en Auditoría">
              <div><dt>Concesiones</dt><dd>{events.granted}</dd></div>
              <div><dt>Retiros</dt><dd>{events.revoked}</dd></div>
            </dl>
          )}
          <p>El historial abarca los registros disponibles del vínculo. Quedan fuera las altas y bajas globales de cuentas y los cambios de rol.</p>
        </>
      )}
      <p className="muted-small">Esta evidencia no modifica el cumplimiento declarado.</p>
    </section>
  );
}

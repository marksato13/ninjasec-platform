import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getInventoryEvidence, type InventoryEvidence } from "@/lib/api/compliance";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import styles from "./compliance.module.css";

type InventoryControl = "A.5.9" | "A.5.10" | "A.5.12";
type Classification = keyof InventoryEvidence["distribution"];
const labels: Record<Classification, string> = {
  public: "Pública", internal: "Interna", confidential: "Confidencial", restricted: "Restringida",
};

export function isInventoryControl(code: string): code is InventoryControl {
  return code === "A.5.9" || code === "A.5.10" || code === "A.5.12";
}

function Distribution({ data }: { data: InventoryEvidence }) {
  const counts = (Object.keys(labels) as Classification[]).map(key => [labels[key], data.distribution[key]] as const);
  return (
    <dl className={styles.distribution} aria-label="Distribución por clasificación de datos">
      {[...counts, ["Sin clasificar", data.total - data.classified] as const].map(([label, count]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <span aria-hidden style={{ width: `${100 * count / data.total}%` }} />
            {count}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Devices({ data, showOwner }: { data: InventoryEvidence; showOwner: boolean }) {
  return (
    <div className={styles.evidenceTable} tabIndex={0} role="region" aria-label="Detalle del inventario">
      <table>
        <caption>{data.items.length < data.total
          ? `Detalle de los primeros ${data.items.length} equipos. Los totales incluyen los ${data.total} equipos del inventario.`
          : "Detalle por equipo"}</caption>
        <thead>
          <tr>
            <th scope="col">Equipo</th>
            {showOwner && <th scope="col">Propietario</th>}
            <th scope="col">Clasificación</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map(item => (
            <tr key={item.device_id}>
              <th scope="row">{item.hostname.trim() || `Equipo #${item.device_id}`}</th>
              {showOwner && <td data-label="Propietario">{item.has_owner ? "Asignado" : "Sin asignar"}</td>}
              <td data-label="Clasificación">
                {item.data_classification ? labels[item.data_classification] : "Sin clasificar"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type EvidenceProps = { code: InventoryControl; viewerId: number; clientId: number };

export function DeviceEvidence({ code, viewerId, clientId }: EvidenceProps) {
  const query = useQuery({
    queryKey: QK.inventoryEvidence(viewerId, clientId),
    queryFn: () => getInventoryEvidence(clientId),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });
  if (query.isPending || query.isFetching) {
    return <p className={styles.evidence} role="status">Consultando el inventario…</p>;
  }
  if (query.isError || query.data.client_id !== clientId) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div role="alert" className={styles.evidence}>
        {denied ? "No tienes acceso a la evidencia de inventario." : "No se pudo consultar el inventario de este cliente."}
        <Button variant="secondary" onClick={() => void query.refetch()}>Reintentar</Button>
      </div>
    );
  }

  const data = query.data;
  const showOwner = code === "A.5.9";
  return (
    <section className={styles.evidence} aria-label={`Evidencia de ${code}`}>
      <header>
        <h5>Inventario de dispositivos</h5>
        <Button variant="link" onClick={() => void query.refetch()}>Actualizar evidencia</Button>
      </header>
      {!data.total ? <p role="status">No hay equipos en el inventario de este cliente.</p> : (
        <>
          <dl className={styles.coverage}>
            <div><dt>Equipos</dt><dd>{data.total}</dd></div>
            {showOwner && <div><dt>Sin propietario</dt><dd>{data.total - data.with_owner}</dd></div>}
            <div><dt>Sin clasificar</dt><dd>{data.total - data.classified}</dd></div>
          </dl>
          {code === "A.5.12" ? <Distribution data={data} /> : <Devices data={data} showOwner={showOwner} />}
        </>
      )}
      <p className="muted-small">La evidencia de inventario no modifica el cumplimiento declarado.</p>
    </section>
  );
}

import { useState } from "react";
import { Layers } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import type { ArchitectureLayer, ArchitectureModel, DashboardClient } from "@/lib/api";
import styles from "./architecture.module.css";

const layers = [
  ["motivation", "Motivación"], ["business", "Negocio"], ["application", "Aplicación"],
  ["technology", "Tecnología"], ["implementation", "Implementación"],
] as const satisfies readonly [ArchitectureLayer, string][];
const states = new Map([["baseline", "Actual"], ["target", "Objetivo"], ["transition", "Transición"]]);
const statuses = new Map([["draft", "Borrador"], ["approved", "Aprobado"], ["superseded", "Reemplazado"]]);

type BrowserProps = {
  models: ArchitectureModel[];
  clients: Pick<DashboardClient, "id" | "company_name">[];
};

export function ModelBrowser({ models, clients }: BrowserProps) {
  const [clientId, setClientId] = useState("");
  const [modelId, setModelId] = useState<number>();
  const names = new Map(clients.map(client => [client.id, client.company_name]));
  const clientName = (id: number) => names.get(id) || `Cliente #${id}`;
  const ids = [...new Set(models.map(model => model.client_id))];
  const visible = models.filter(model => !clientId || String(model.client_id) === clientId);
  // Nunca conservar un objeto del resultado anterior al actualizar o cambiar de cliente.
  const selected = visible.find(model => model.id === modelId) ?? visible[0];

  return (
    <div className={styles.browser}>
      <section className={`panel ${styles.index}`} aria-label="Modelos de arquitectura">
        <label className="form-field">
          <span className="form-label">Cliente</span>
          <select className="input" value={clientId} onChange={event => {
            setClientId(event.target.value);
            setModelId(undefined);
          }}>
            <option value="">Todos los clientes</option>
            {clientId && !visible.length && <option value={clientId}>Cliente sin modelos</option>}
            {ids.map(id => <option key={id} value={id}>{clientName(id)}</option>)}
          </select>
        </label>
        <h3 className={styles.heading}>Modelos ({visible.length})</h3>
        <div className={styles.models}>
          {visible.map(model => (
            <button key={model.id} type="button" aria-pressed={selected?.id === model.id}
              className={styles.model} onClick={() => setModelId(model.id)}>
              <strong>{model.name}</strong>
              {!clientId && <span>{clientName(model.client_id)}</span>}
              <span>Versión {model.version} · {states.get(model.state) ?? model.state}</span>
            </button>
          ))}
        </div>
      </section>
      {selected ? (
        <ModelLayers key={selected.id} model={selected} client={clientName(selected.client_id)} />
      ) : (
        <EmptyState icon={Layers} title="Este cliente ya no tiene modelos disponibles"
          action={{ label: "Ver todos los clientes", onClick: () => setClientId("") }} />
      )}
    </div>
  );
}

function ModelLayers({ model, client }: { model: ArchitectureModel; client: string }) {
  const elements = model.elements.filter(item => item.model_id === model.id);
  const [layer, setLayer] = useState<ArchitectureLayer>(() =>
    layers.find(([key]) => elements.some(item => item.layer === key))?.[0] ?? "motivation"
  );
  const rows = elements.filter(item => item.layer === layer);
  const label = layers.find(([key]) => key === layer)?.[1];

  return (
    <section className={`panel ${styles.detail}`} aria-label="Detalle del modelo">
      <div className="panel-head">
        <div>
          <h3>{model.name}</h3>
          <p>{client} · Versión {model.version}{model.adm_phase && ` · Fase ADM ${model.adm_phase}`}</p>
        </div>
        <span className={`badge ${model.status === "approved" ? "badge-approved" : "badge-draft"}`}>
          {statuses.get(model.status) ?? model.status}
        </span>
      </div>

      <div role="group" aria-label="Capas del modelo" className={styles.layers}>
        {layers.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={key === layer} onClick={() => setLayer(key)}>
            {name} <span>{elements.filter(item => item.layer === key).length}</span>
          </button>
        ))}
      </div>

      {!elements.length ? (
        <EmptyState icon={Layers} title="Este modelo aún no tiene elementos"
          description="Elige otro modelo para consultar sus capas." />
      ) : !rows.length ? (
        <EmptyState icon={Layers} title={`La capa de ${label} no tiene elementos`}
          description="Selecciona una capa con elementos para ver el detalle." />
      ) : (
        <table className={styles.table}>
          <caption className="sr-only">{model.name}, capa de {label}</caption>
          <thead>
            <tr>
              <th scope="col">Elemento</th>
              <th scope="col">Tipo ArchiMate</th>
              <th scope="col">Origen</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(item => (
              <tr key={item.id}>
                <td>
                  <strong>{item.name}</strong>
                  {item.description && <p>{item.description}</p>}
                </td>
                <td data-label="Tipo ArchiMate">{item.element_type}</td>
                <td data-label="Origen">
                  {item.source_module || "Sin referencia"}{item.source_id && ` #${item.source_id}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

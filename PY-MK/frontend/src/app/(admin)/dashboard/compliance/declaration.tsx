import { useState } from "react";
import { Pencil, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { ControlStatus, SoaSummary } from "@/lib/api/compliance";
import { applicability, categories, emptyFilters, filterControls, statuses } from "./controls";
import { ControlEditor } from "./control-editor";
import { ConfigurationEvidence } from "./configuration-evidence";
import { DeviceEvidence, isInventoryControl } from "./device-evidence";
import { FindingEvidence } from "./finding-evidence";
import { IncidentEvidence } from "./incident-evidence";
import { PortalAccessEvidence } from "./portal-access-evidence";
import styles from "./compliance.module.css";

type DeclarationProps = {
  summary: SoaSummary;
  canEdit: boolean;
  inventoryViewerId?: number;
  ticketViewerId?: number;
  reviewViewerId?: number;
  portalViewerId?: number;
  refreshing: boolean;
  editing: ControlStatus | null;
  setEditing: (control: ControlStatus | null) => void;
};

export function Declaration({
  summary, canEdit, inventoryViewerId, ticketViewerId, reviewViewerId, portalViewerId, refreshing, editing, setEditing,
}: DeclarationProps) {
  const [filters, setFilters] = useState(emptyFilters);
  const [expanded, setExpanded] = useState<number | null>(null);
  const rows = filterControls(summary.controls, filters);
  const { total_controls: total, applicable_controls: applicable, implemented_controls: implemented } = summary;
  const excluded = total - applicable;
  const percentage = summary.compliance_percentage;

  return (
    <article className={`panel ${styles.declaration}`}>
      <header className={styles.summary}>
        <div>
          <h3>{summary.framework} · Anexo A</h3>
          <p>
            {implemented} de {applicable} {applicable === 1 ? "control aplicable implementado" : "controles aplicables implementados"}
            {" · "}{excluded} {excluded === 1 ? "excluido" : "excluidos"}
          </p>
        </div>
        {applicable ? (
          <div className={styles.summaryProgress}>
            <span>Cumplimiento declarado</span>
            <strong>{percentage.toLocaleString("es-PE")} %</strong>
            <progress value={percentage} max={100} aria-label="Cumplimiento declarado del cliente" />
          </div>
        ) : <strong>Sin controles aplicables</strong>}
      </header>

      <fieldset className="filter-bar" disabled={!!editing}>
        <legend className="sr-only">Filtrar controles</legend>
        <label className="form-field">
          <span className="form-label">Buscar control</span>
          <input className="input" type="search" placeholder="Código o título" value={filters.search}
            onChange={event => setFilters({ ...filters, search: event.target.value })} />
        </label>
        <label className="form-field">
          <span className="form-label">Categoría</span>
          <select className="input" value={filters.category} onChange={event => setFilters({ ...filters, category: event.target.value })}>
            <option value="">Todas las categorías</option>
            {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="form-field">
          <span className="form-label">Estado</span>
          <select className="input" value={filters.state} onChange={event => setFilters({ ...filters, state: event.target.value })}>
            <option value="">Todos los estados</option>
            <optgroup label="Aplicabilidad">
              {Object.entries(applicability).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </optgroup>
            <optgroup label="Implementación">
              {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </optgroup>
          </select>
        </label>
      </fieldset>

      <div className={styles.results}>
        <span role="status">{refreshing ? "Actualizando controles…" : `${rows.length} de ${total} controles`}</span>
        {editing ? (
          <a href="#control-editor">Guarda o cancela la edición de {editing.code} para cambiar de cliente o filtros.</a>
        ) : Object.values(filters).some(Boolean) && (
          <Button variant="link" onClick={() => setFilters(emptyFilters)}>Limpiar filtros</Button>
        )}
      </div>

      {!rows.length ? (
        <EmptyState icon={SearchX} title="Ningún control coincide" description="Prueba con otro código, título o filtro." />
      ) : (
        <ul aria-label="Controles del Anexo A">
          {rows.map(control => {
            const current = editing?.control_id === control.control_id;
            const excluded = control.applicability === "not_applicable";
            const inventory = !excluded && inventoryViewerId && isInventoryControl(control.code) ? control.code : null;
            const configurations = !excluded && !!inventoryViewerId && control.code === "A.8.9";
            const incidents = !excluded && !!ticketViewerId && control.code === "A.5.24";
            const findings = !excluded && !!reviewViewerId && control.code === "A.8.8";
            const portal = !excluded && portalViewerId && (control.code === "A.5.15" || control.code === "A.5.16")
              ? control.code : null;
            const source = inventory ? "inventario"
              : incidents ? "tickets de seguridad"
              : findings ? "revisiones"
              : configurations ? "configuraciones"
              : portal ? "acceso al portal" : null;
            const open = expanded === control.control_id;
            return (
              <li key={control.control_id} className={styles.row} data-editing={current}>
                <div className={styles.identity}>
                  <span className={styles.code}>{control.code}</span>
                  <div>
                    <h4 lang="en">{control.title}</h4>
                    <span>{categories[control.category] ?? control.category}</span>
                    {control.justification && !current && <p className={styles.reason}>{control.justification}</p>}
                    {source && (
                      <div>
                        <Button variant="link" aria-expanded={open} aria-label={`Evidencia de ${source} de ${control.code}`}
                          onClick={() => setExpanded(open ? null : control.control_id)}>
                          {open ? "Ocultar evidencia" : `Ver evidencia de ${source}`}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
                <span className={styles.state} data-state={excluded ? "not_applicable" : control.implementation_status}>
                  {excluded ? "No aplica" : statuses[control.implementation_status]}
                </span>
                <span className={styles.maturity}>
                  {!excluded && <>Madurez <b>{control.maturity_level}/5</b></>}
                </span>
                {canEdit && (
                  <Button variant="ghost" aria-label={`Editar ${control.code}`} aria-expanded={current}
                    disabled={!!editing || refreshing} onClick={() => setEditing(control)}>
                    <Pencil aria-hidden /> Editar
                  </Button>
                )}
                {open && inventory && inventoryViewerId && (
                  <DeviceEvidence code={inventory} viewerId={inventoryViewerId} clientId={summary.client_id} />
                )}
                {open && configurations && inventoryViewerId && (
                  <ConfigurationEvidence viewerId={inventoryViewerId} clientId={summary.client_id} />
                )}
                {open && incidents && ticketViewerId && (
                  <IncidentEvidence viewerId={ticketViewerId} clientId={summary.client_id} />
                )}
                {open && findings && reviewViewerId && (
                  <FindingEvidence viewerId={reviewViewerId} clientId={summary.client_id} />
                )}
                {open && portal && portalViewerId && (
                  <PortalAccessEvidence code={portal} viewerId={portalViewerId} clientId={summary.client_id} />
                )}
                {current && canEdit && (
                  <ControlEditor clientId={summary.client_id} control={editing} onClose={() => setEditing(null)} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

import Link from "next/link";
import { useId, useState } from "react";

import { methodologies, scenarios, stages } from "./workflow-content";
import styles from "./workflow-explorer.module.css";

export function WorkflowExplorer() {
  const id = useId();
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const [method, setMethod] = useState<keyof typeof methodologies>("Libre");
  const scenario = scenarios.find(({ id }) => id === scenarioId) ?? scenarios[0];
  const methodology = methodologies[method];

  return (
    <div className={styles.explorer}>
      <p>Elige un caso y compara cómo organizar el trabajo. Los ejemplos son ficticios: no representan proyectos ni aprobaciones reales.</p>

      <div className={styles.controls}>
        <label htmlFor={`${id}-scenario`}>Escenario de desarrollo</label>
        <select id={`${id}-scenario`} value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>
          {scenarios.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
        <fieldset>
          <legend>Metodología</legend>
          <div className={styles.options}>
            {(Object.keys(methodologies) as (keyof typeof methodologies)[]).map((name) => (
              <div key={name}>
                <input id={`${id}-${name}`} type="radio" name={`${id}-method`} checked={method === name} onChange={() => setMethod(name)} />
                <label htmlFor={`${id}-${name}`}>{name}</label>
              </div>
            ))}
          </div>
        </fieldset>
        <div role="status" aria-atomic="true" className={styles.context}>
          <p><strong>Caso ficticio:</strong> {scenario.context}</p>
          <p><strong>{method}:</strong> {methodology.summary}</p>
        </div>
      </div>

      <h2 id={`${id}-flow`}>Diagrama del flujo</h2>
      <p>Abre cualquier etapa para ver sus subetapas, un ejemplo y qué debe aprobarse antes de avanzar. Los puntos de aprobación se mantienen con las tres metodologías.</p>
      <ol className={styles.flow} aria-labelledby={`${id}-flow`}>
        {stages.map((stage) => (
          <li key={stage.id}>
            <details>
              <summary>{stage.title}</summary>
              <div className={styles.stageBody}>
                <h3>Subetapas</h3>
                <ol>
                  {stage.steps.map((step) => <li key={step}>{step}</li>)}
                  {stage.id === "preparation" ? <li>{methodology.preparation}</li> : null}
                  {stage.id === "delivery" ? <li>{methodology.delivery}</li> : null}
                </ol>
                <h3>Ejemplo ficticio</h3>
                <p>{scenario.examples[stage.id]}</p>
                <h3>Punto de aprobación</h3>
                <p>{stage.approval}</p>
                {stage.links.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
              </div>
            </details>
          </li>
        ))}
      </ol>

      <h2>Del ejemplo a tu trabajo real</h2>
      <p>Para consultar registros reales, abre las pantallas existentes según tus permisos.</p>
      <ul className={styles.resources}>
        <li><Link href="/dashboard/projects" prefetch={false}>Proyectos</Link>: abre tu proyecto y consulta sus pestañas Documentos y Aceptación.</li>
        <li><Link href="/dashboard/despliegues" prefetch={false}>Registro de despliegues</Link>: consulta las versiones registradas por sistema y entorno.</li>
      </ul>
    </div>
  );
}

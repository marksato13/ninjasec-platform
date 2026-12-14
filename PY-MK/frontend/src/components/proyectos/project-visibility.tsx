import { LockKeyhole } from "lucide-react";
import styles from "./tarjeta-proyecto.module.css";

type Props = {
  summary: string | null;
  onChange: (value: string | null) => void;
  editing?: boolean;
};

export function ProjectVisibility({ summary, onChange, editing = false }: Props) {
  return (
    <fieldset className={styles.visibility}>
      <legend><LockKeyhole size={16} aria-hidden="true" /> Acceso de administradores</legend>
      <label>
        Visibilidad del detalle
        <select value={summary === null ? "line" : "team"}
          onChange={event => onChange(event.target.value === "line" ? null : "")}>
          <option value="team">Solo el equipo y el superadmin</option>
          <option value="line">Administradores de la línea</option>
        </select>
      </label>
      {summary !== null && <>
        <label>
          Resumen para otros administradores
          <textarea value={summary} maxLength={240} rows={2} onChange={event => onChange(event.target.value)}
            placeholder="Describe el objetivo sin datos de clientes ni enlaces internos." />
        </label>
        <p>Los demás administradores de la línea verán solo el nombre y este resumen.
          {!editing && " Serás la única persona del equipo al crear el proyecto."}</p>
      </>}
    </fieldset>
  );
}

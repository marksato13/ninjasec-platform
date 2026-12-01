"use client";

/**
 * Selector de modo del panel: Todo · Ninja Sec · Ninja Dev (plan 34).
 *
 * Grupo de radios con aspecto de control segmentado: se navega con flechas como
 * cualquier radiogroup nativo y el lector de pantalla anuncia el modo activo.
 * Solo para super_admin y admin; el resto ve todo.
 */

import { Code2, LayoutGrid, ShieldCheck } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId } from "react";

import { getMisMenus } from "@/lib/api";
import { type Modo, NOMBRE_MODO, setFamilias, setModo, useModo } from "@/lib/modo";
import { QK } from "@/lib/query-keys";

import styles from "./selector-modo.module.css";

const OPCIONES: { modo: Modo; Icono: typeof LayoutGrid }[] = [
  { modo: "todo", Icono: LayoutGrid },
  { modo: "sec", Icono: ShieldCheck },
  { modo: "dev", Icono: Code2 },
];

export function SelectorModo() {
  const modo = useModo();
  const nombre = useId();
  const { data } = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, staleTime: 60_000 });
  const familias = data?.families;

  useEffect(() => {
    if (familias) setFamilias(familias);
  }, [familias]);

  // Con una sola familia no hay nada que elegir: el servidor ya da solo lo suyo.
  if (!familias || familias.length < 2) return null;

  return (
    <fieldset className={styles.grupo} data-modo={modo}>
      <legend className={styles.oculto}>Modo del panel</legend>
      {OPCIONES.map(({ modo: m, Icono }) => (
        <label key={m} className={styles.opcion} data-activo={modo === m} data-linea={m}>
          <input
            className={styles.oculto}
            type="radio"
            name={nombre}
            value={m}
            checked={modo === m}
            onChange={() => setModo(m)}
          />
          <Icono size={14} strokeWidth={2} aria-hidden="true" />
          <span className={styles.texto}>{NOMBRE_MODO[m]}</span>
        </label>
      ))}
    </fieldset>
  );
}

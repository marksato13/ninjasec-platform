"use client";

/**
 * Modo del panel: Todo, Ninja Sec o Ninja Dev (plan 34).
 *
 * Es una PREFERENCIA DE VISTA, no un permiso: filtra lo que el frontend muestra y
 * nunca cambia lo que el backend deja hacer. Se guarda en el navegador; si el
 * almacenamiento está bloqueado, el modo vive solo en memoria y la pantalla
 * funciona igual.
 *
 * Sin proveedor de React: un almacén mínimo con `useSyncExternalStore`, así
 * cualquier componente lo lee con `useModo()` sin envolver el layout.
 */

import { useSyncExternalStore } from "react";
import type { MisMenus } from "@/lib/api/navigation";

export type Modo = "todo" | "sec" | "dev";
export type Linea = "sec" | "dev";

const CLAVE = "ninjatech_modo";
const MODOS: readonly Modo[] = ["todo", "sec", "dev"];

let actual: Modo = "todo";
// El filtro global solo aplica mientras haya un selector disponible para cambiarlo.
let selectorEnabled = false;
let leido = false;
const oyentes = new Set<() => void>();

function leerGuardado(): Modo {
  try {
    const v = window.localStorage.getItem(CLAVE);
    return MODOS.includes(v as Modo) ? (v as Modo) : "todo";
  } catch {
    return "todo";
  }
}

function aplicarAlDocumento(modo: Modo) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.mode = modo;
}

function effectiveMode(): Modo {
  return selectorEnabled ? actual : "todo";
}

function publish() {
  aplicarAlDocumento(effectiveMode());
  oyentes.forEach((f) => f());
}

/** Al salir de un panel con selector se suspende el filtro sin borrar la preferencia. */
export function setModeSelectorEnabled(enabled: boolean) {
  if (enabled === selectorEnabled) return;
  selectorEnabled = enabled;
  if (enabled && !leido) {
    actual = leerGuardado();
    leido = true;
  }
  publish();
}

export function setModo(modo: Modo) {
  if (!selectorEnabled || modo === actual) return;
  actual = modo;
  try {
    window.localStorage.setItem(CLAVE, modo);
  } catch {
    /* almacenamiento bloqueado: el modo dura lo que dure la pestaña */
  }
  publish();
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

/** En el servidor siempre "todo": el primer render coincide y luego se ajusta. */
export function useModo(): Modo {
  return useSyncExternalStore(suscribir, effectiveMode, () => "todo");
}

/** ¿Algo de esta línea se muestra en este modo? Sin línea (null) = de las dos. */
export function visibleEnModo(linea: Linea | null | undefined, modo: Modo): boolean {
  return modo === "todo" || !linea || linea === modo;
}

/** La clasificación del servidor manda tanto en la barra como en los atajos. */
export function visibleMenuPath(nav: MisMenus, path: string, mode: Modo, fallback?: Linea): boolean {
  let line: Linea | "comun" = fallback ?? "comun";
  if (Object.hasOwn(nav, "lines")) {
    const { lines } = nav;
    if (!lines || typeof lines !== "object" || Array.isArray(lines) || !Object.hasOwn(lines, path)) return false;
    line = lines[path];
  }
  return line === "comun" || ((line === "sec" || line === "dev")
    && Array.isArray(nav.families) && nav.families.includes(line) && visibleEnModo(line, mode));
}

export const NOMBRE_MODO: Record<Modo, string> = {
  todo: "Todo",
  sec: "Ninja Sec",
  dev: "Ninja Dev",
};

"use client";

import { useEffect, useRef, useState } from "react";

import {
  COLOR_ESTADO,
  NOMBRE_ESTADO,
  NOMBRE_HERRAMIENTA,
  montarOficina,
  type Mando,
} from "./escena";
import type { PersonaOficina } from "@/lib/api/oficina";
import s from "./planta.module.css";

interface Props {
  gente: PersonaOficina[];
  /** A quién resaltar; al pulsar un rótulo se avisa con `onElegir`. */
  elegido: number | null;
  onElegir: (userId: number) => void;
}

interface Rotulo {
  user_id: number;
  x: number;
  y: number;
  visible: boolean;
}

/**
 * La planta en 3D con los rótulos encima, en HTML.
 *
 * Los rótulos no son texturas dentro de la escena: son `<button>` de verdad,
 * así que se leen con lector de pantalla, se recorren con el tabulador y se
 * pueden pulsar. Un texto pintado sobre un polígono no es ninguna de las tres.
 */
export function PlantaOficina({ gente, elegido, onElegir }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mando = useRef<Mando | null>(null);
  const [rotulos, setRotulos] = useState<Rotulo[]>([]);

  useEffect(() => {
    const nodo = contenedor.current;
    if (!nodo) return;
    const m = montarOficina(nodo, gente);
    mando.current = m;

    // Los rótulos se refrescan a 20 por segundo, no a 60: siguen al muñeco sin
    // que React vuelva a pintar en cada cuadro del bucle de Three.
    const reloj = window.setInterval(() => setRotulos(m.rotulos()), 50);

    return () => {
      window.clearInterval(reloj);
      m.destruir();
      mando.current = null;
    };
    // Se monta una sola vez: los datos entran por `actualizar`, no remontando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mando.current?.actualizar(gente);
  }, [gente]);

  const porId = new Map(gente.map((p) => [p.user_id, p]));

  return (
    <div className={s.planta}>
      <div ref={contenedor} className={s.lienzo} />
      <div className={s.rotulos}>
        {rotulos.map((r) => {
          const p = porId.get(r.user_id);
          if (!p || !r.visible) return null;
          const herramientas = p.tools.map((t) => NOMBRE_HERRAMIENTA[t] ?? t).join(" · ");
          return (
            <button
              key={r.user_id}
              type="button"
              className={s.rotulo}
              data-elegido={r.user_id === elegido || undefined}
              style={{ left: `${r.x}px`, top: `${r.y}px` }}
              onClick={() => onElegir(r.user_id)}
            >
              <span className={s.punto} style={{ background: COLOR_ESTADO[p.status] }} aria-hidden />
              <strong>{p.full_name}</strong>
              <span className={s.detalle}>
                {NOMBRE_ESTADO[p.status]}
                {herramientas && ` · ${herramientas}`}
              </span>
            </button>
          );
        })}
      </div>
      <p className={s.ayuda}>Arrastra para girar la planta · rueda para acercar</p>
    </div>
  );
}

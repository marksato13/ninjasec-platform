"use client";

import { useState } from "react";
import { getInitials } from "@/lib/role-utils";
import { resolverUrlArchivo } from "@/lib/media";

type AvatarProps = {
  name: string;
  photo?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "xxl";
};

/** Cuántos dibujos hay. El backend valida el mismo rango. */
export const VARIANTES_AVATAR = 6;

/**
 * `avatar_url` guarda los tres casos en una columna, y aquí se separan:
 * vacío son las iniciales de siempre, `gen:<n>` es uno de los dibujos y
 * cualquier otra cosa es la imagen que la persona subió.
 */
export function varianteDibujada(valor?: string | null): number | null {
  if (!valor?.startsWith("gen:")) return null;
  const n = Number.parseInt(valor.slice(4), 10);
  return Number.isInteger(n) && n >= 0 && n < VARIANTES_AVATAR ? n : null;
}

export function Avatar({ name, photo, size = "md" }: AvatarProps) {
  const [failed, setFailed] = useState<string>();
  const dibujo = varianteDibujada(photo);

  // Un dibujo no es una URL: pedirlo como imagen daría 404 en cada avatar.
  if (dibujo !== null) {
    return (
      <span className="avatar" data-size={size} data-gen={dibujo} title={name} aria-hidden="true">
        {getInitials(name)}
      </span>
    );
  }

  // Se resuelve aquí y no en cada pantalla: el backend devuelve la clave como
  // ruta suya (`/uploads/…`), y si la API vive en otro origen el navegador la
  // buscaría en el del frontend. Hacerlo dentro vale para los nueve usos.
  const src = resolverUrlArchivo(photo);

  return (
    <span className="avatar" data-size={size} title={name} aria-hidden="true">
      {src && src !== failed ? (
        // La foto puede venir de un dominio del cliente, fuera del optimizador de Next.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} />
      ) : getInitials(name)}
    </span>
  );
}

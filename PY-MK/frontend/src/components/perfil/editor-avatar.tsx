"use client";

import { useRef, useState } from "react";
import { Upload, X } from "lucide-react";

import { AuthUser, elegirMiAvatarDibujado, quitarMiAvatar, subirMiAvatar } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { Avatar, VARIANTES_AVATAR, varianteDibujada } from "@/components/ui/avatar";

/** Lo mismo que acepta el backend; decirlo aquí evita el viaje para oír que no. */
const TIPOS = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 2 * 1024 * 1024;

export function EditorAvatar({ user, onCambio }: { user: AuthUser; onCambio: () => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const nombre = user.name || user.full_name || user.email;
  const actual = user.avatar_url ?? null;
  const elegida = varianteDibujada(actual);

  async function conAviso(accion: () => Promise<unknown>, exito: string) {
    setOcupado(true);
    try {
      await accion();
      notifySuccess(exito);
      onCambio();
    } catch (err) {
      notifyError("No se pudo cambiar la foto", err instanceof Error ? err.message : "");
    } finally {
      setOcupado(false);
    }
  }

  function alElegirArchivo(event: React.ChangeEvent<HTMLInputElement>) {
    const archivo = event.target.files?.[0];
    // Se limpia siempre: sin esto, elegir el mismo archivo otra vez no
    // dispara el evento y parece que el botón dejó de funcionar.
    event.target.value = "";
    if (!archivo) return;
    if (archivo.size > MAX_BYTES) {
      notifyError("La imagen pesa más de 2 MB", "Prueba con una más pequeña.");
      return;
    }
    void conAviso(() => subirMiAvatar(archivo), "Foto actualizada");
  }

  return (
    <div className="editor-avatar">
      <Avatar name={nombre} photo={actual} size="xxl" />

      <div className="editor-avatar-acciones">
        <p className="eyebrow">Tu foto</p>
        <p className="form-hint">
          Sube una imagen o elige un dibujo. Si no haces ninguna de las dos, se usan tus iniciales.
        </p>

        <div className="editor-avatar-botones">
          <input
            ref={entrada}
            type="file"
            accept={TIPOS}
            onChange={alElegirArchivo}
            hidden
            aria-hidden="true"
            tabIndex={-1}
          />
          <button
            className="button button-secondary button-sm"
            type="button"
            disabled={ocupado}
            onClick={() => entrada.current?.click()}
          >
            <Upload size={16} aria-hidden="true" />
            Subir imagen
          </button>
          {actual && (
            <button
              className="button button-ghost button-sm"
              type="button"
              disabled={ocupado}
              onClick={() => void conAviso(quitarMiAvatar, "Volviste a tus iniciales")}
            >
              <X size={16} aria-hidden="true" />
              Quitar
            </button>
          )}
        </div>

        <fieldset className="editor-avatar-dibujos">
          <legend className="form-hint">O elige un dibujo</legend>
          {Array.from({ length: VARIANTES_AVATAR }, (_, n) => (
            <button
              key={n}
              type="button"
              className="editor-avatar-dibujo"
              disabled={ocupado}
              aria-pressed={elegida === n}
              onClick={() => void conAviso(() => elegirMiAvatarDibujado(n), "Dibujo elegido")}
            >
              <Avatar name={nombre} photo={`gen:${n}`} size="sm" />
              <span className="sr-only">{`Dibujo ${n + 1} de ${VARIANTES_AVATAR}`}</span>
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

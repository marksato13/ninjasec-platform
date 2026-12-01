"use client";

import { useState } from "react";

import { crearEnlaceClave, type DashboardUser } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { Modal } from "@/components/ui/modal";

/** Da un enlace de un solo uso; la persona elige su contraseña y nadie más la conoce. */
export function EnlaceClave({ user }: { user: DashboardUser }) {
  const [enlace, setEnlace] = useState("");
  const [creando, setCreando] = useState(false);
  if (!user.is_active || user.role_code === "super_admin") return null;

  async function crear() {
    setCreando(true);
    try {
      const { token } = await crearEnlaceClave(user.id);
      setEnlace(`${window.location.origin}/clave#${token}`);
    } catch (e) {
      notifyError("No se pudo crear el enlace", e instanceof Error ? e.message : undefined);
    } finally {
      setCreando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      notifySuccess("Enlace copiado");
    } catch {
      notifyError("No se pudo copiar", "Selecciona el enlace y cópialo a mano.");
    }
  }

  return (
    <>
      <button className="button button-ghost button-sm" type="button" disabled={creando} onClick={crear} aria-label={`Enlace de contraseña para ${user.full_name}`}>
        {creando ? "Creando…" : "Enlace de contraseña"}
      </button>
      <Modal isOpen={enlace !== ""} title={`Enlace de contraseña de ${user.full_name}`} onClose={() => setEnlace("")}>
        <div className="entity-form">
          <p className="muted-small" style={{ margin: 0 }}>
            Pásaselo en privado: quien lo tenga elige la contraseña de esta cuenta. Sirve una vez y caduca en 24 horas. Si
            creas otro, este deja de valer. Al usarlo se cierran sus sesiones abiertas.
          </p>
          <input aria-label="Enlace de contraseña" readOnly value={enlace} onFocus={(e) => e.currentTarget.select()} />
          <div className="panel-actions">
            <button className="button button-primary" type="button" onClick={copiar}>Copiar enlace</button>
            <button className="button button-ghost" type="button" onClick={() => setEnlace("")}>Cerrar</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

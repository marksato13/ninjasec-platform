"use client";

import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { generateBackupCodes } from "@/lib/api/auth-api";
import { Modal } from "@/components/ui/modal";
import styles from "./recovery.module.css";

export function BackupCodes({ close }: { close: () => void }) {
  const [batch, setBatch] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const password = String(new FormData(form).get("current"));
    setBusy(true);
    setError("");
    try {
      const result = await generateBackupCodes(password);
      setBatch(result.codes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron generar los códigos.");
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  return (
    <Modal isOpen title="Códigos de respaldo" onClose={() => { if (!busy) close(); }}>
      {batch.length ? (
        <div className={styles.stack}>
          <strong role="status">Guarda estos códigos ahora. Solo se muestran una vez.</strong>
          <div className={styles.codes}>{batch.map((code, i) => <code key={i}>{code}</code>)}</div>
          <p className={styles.help}>Guárdalos en tu gestor de contraseñas o en papel. No los compartas. Al usar uno, vence todo el grupo.</p>
          <button type="button" className="button button-primary" onClick={close}>Ya los guardé</button>
        </div>
      ) : (
        <form onSubmit={generate} className="entity-form">
          <div className={styles.notice}>
            <ShieldCheck aria-hidden />
            <p>Genera cinco códigos personales antes de perder el acceso. Podrás usar uno desde «¿Olvidaste tu contraseña?» con el correo de tu cuenta.</p>
          </div>
          <p className={styles.help}>Generarlos reemplaza los anteriores. Cambiar tu contraseña también los invalida.</p>
          <label>Contraseña actual
            <input type="password" name="current" autoComplete="current-password" required maxLength={128} readOnly={busy} />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="panel-actions">
            <button type="button" className="button button-ghost" disabled={busy} onClick={close}>Cancelar</button>
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? "Generando…" : "Generar nuevos códigos"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

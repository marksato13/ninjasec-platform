"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getClientAccess,
  getClientAccessCandidates,
  grantClientAccess,
  revokeClientAccess,
  type ClientAccessCandidate,
  type ClientAccessItem,
} from "@/lib/api";
import { confirmAction, notifyError, notifySuccess } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";

const FILA = "table-row !grid-cols-[1.2fr_1.4fr_1fr_120px] max-[900px]:!grid-cols-[minmax(0,1fr)] [overflow-wrap:anywhere]";

/** Quién entra al portal de esta empresa. Solo administración. */
export function AccesoCliente({ clientId }: { clientId: number }) {
  const qc = useQueryClient();
  const [userId, setUserId] = useState("");
  const [cargo, setCargo] = useState("");
  const [guardando, setGuardando] = useState(false);

  const acceso = useQuery<ClientAccessItem[]>({
    queryKey: QK.clientAccess(clientId),
    queryFn: () => getClientAccess(clientId),
    enabled: !!clientId,
  });
  const libres = useQuery<ClientAccessCandidate[]>({
    queryKey: QK.clientAccessCandidates(clientId),
    queryFn: () => getClientAccessCandidates(clientId),
    enabled: !!clientId,
  });

  function refrescar() {
    qc.invalidateQueries({ queryKey: QK.clientAccess(clientId) });
    // Quien entra o sale de una empresa cambia la lista de todas.
    qc.invalidateQueries({ queryKey: QK.clientAccessCandidatesAll() });
  }

  async function dar(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setGuardando(true);
    try {
      await grantClientAccess(clientId, { user_id: Number(userId), position_title: cargo.trim() || null });
      notifySuccess("Acceso concedido");
      setUserId("");
      setCargo("");
    } catch (err) {
      notifyError("No se pudo dar acceso", err instanceof Error ? err.message : undefined);
    } finally {
      refrescar();
      setGuardando(false);
    }
  }

  async function retirar(item: ClientAccessItem) {
    const ok = await confirmAction({
      title: `¿Retirar el acceso de ${item.full_name}?`,
      text: "Dejará de ver los datos de esta empresa. Su cuenta no se borra.",
      confirmText: "Retirar acceso",
    });
    if (!ok) return;
    setGuardando(true);
    try {
      await revokeClientAccess(clientId, item.user_id);
      notifySuccess("Acceso retirado");
    } catch (err) {
      notifyError("No se pudo retirar el acceso", err instanceof Error ? err.message : undefined);
    } finally {
      refrescar();
      setGuardando(false);
    }
  }

  const lista = acceso.data ?? [];
  const candidatos = libres.data ?? [];

  return (
    <article className="panel" style={{ display: "grid", gap: 14 }}>
      <form className="entity-form" onSubmit={dar}>
        <h3 style={{ margin: 0 }}>Dar acceso al portal</h3>
        {libres.isError ? (
          <p className="form-error" role="alert">No se pudieron cargar los usuarios sin empresa.</p>
        ) : libres.isLoading ? (
          <p className="muted-small" style={{ margin: 0 }}>Cargando usuarios…</p>
        ) : candidatos.length === 0 ? (
          <p className="muted-small" style={{ margin: 0 }}>
            No hay usuarios con rol cliente sin empresa. Créalo primero en <Link href="/dashboard/users">Usuarios</Link>.
          </p>
        ) : (
          <>
            <select aria-label="Usuario" value={userId} onChange={(e) => setUserId(e.target.value)} required>
              <option value="">Selecciona un usuario</option>
              {candidatos.map((c) => <option key={c.user_id} value={c.user_id}>{c.full_name} ({c.email})</option>)}
            </select>
            <input aria-label="Cargo en la empresa" placeholder="Cargo en la empresa (opcional)" value={cargo} onChange={(e) => setCargo(e.target.value)} maxLength={120} />
            <div className="panel-actions">
              <button className="button button-primary" type="submit" disabled={guardando || !userId}>Dar acceso</button>
            </div>
          </>
        )}
      </form>

      {acceso.isError ? (
        <p className="form-error" role="alert">No se pudo cargar el acceso de este cliente.</p>
      ) : acceso.isLoading ? (
        <p className="muted-small" style={{ margin: 0 }}>Cargando accesos…</p>
      ) : lista.length === 0 ? (
        <div className="empty-state">Nadie de este cliente tiene acceso.</div>
      ) : (
        <div className="table-like">
          <div className={`${FILA} table-head max-[900px]:!hidden`}>
            <span>Usuario</span><span>Correo</span><span>Cargo</span><span>Acción</span>
          </div>
          {lista.map((item) => (
            <div className={FILA} key={item.user_id}>
              <span>{item.full_name}</span>
              <span>{item.email}</span>
              <span>{item.position_title || "Sin cargo"}</span>
              <span>
                <button className="button button-ghost button-sm" type="button" aria-label={`Retirar acceso de ${item.full_name}`} disabled={guardando} onClick={() => retirar(item)}>
                  Retirar
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

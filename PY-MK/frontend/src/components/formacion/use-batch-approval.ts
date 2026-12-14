import { useLayoutEffect, useRef, useState } from "react";

import { confirmApprove } from "@/lib/alerts";
import { verifyUserCertification, verifyUserSkill } from "@/lib/api";
import { ApiError } from "@/lib/session-expired";

export const BATCH_LIMIT = 20;

export type Approval = {
  kind: "skill" | "cert";
  id: number;
  label: string;
  version: string;
};

type Result = { approved: number; failures: { item: Approval; reason: string }[] };
type Progress = { completed: number; total: number };

function unchanged(visible: Map<string, Approval>, item: Approval) {
  return visible.get(`${item.kind}:${item.id}`)?.version === item.version;
}

/** El lote conserva la identidad del registro y el contenido que se revisó. */
export function useBatchApproval(visible: Map<string, Approval>, refresh: () => Promise<unknown>) {
  const [selected, setSelected] = useState<Approval[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = useRef<Map<string, Approval> | null>(null);

  // Al desmontar la pestaña o cambiar de perfil se detiene la cola, incluso con el diálogo abierto.
  useLayoutEffect(() => {
    current.current = visible;
    return () => { current.current = null; };
  }, [visible]);

  const selection = selected.filter(item => unchanged(visible, item));
  const marked = new Set(selection.map(item => item.version));

  function choose(items: Approval[]) {
    if (locked.current) return;
    setSelected(items.slice(0, BATCH_LIMIT));
    setResult(null);
  }

  function toggle(item: Approval) {
    choose(marked.has(item.version) ? selection.filter(other => other.version !== item.version) : [...selection, item]);
  }

  function discard(key: string) {
    if (!locked.current) {
      setSelected(items => items.filter(item => key !== (item.kind + ":" + item.id)));
    }
  }

  async function approve() {
    if (locked.current || !selection.length || selection.length > BATCH_LIMIT) return;
    locked.current = true;
    setBusy(true);
    const skills = selection.filter(item => item.kind === "skill").length;
    const certs = selection.length - skills;
    const summary: Result = { approved: 0, failures: [] };
    const retry: Approval[] = [];
    try {
      const confirmed = await confirmApprove({
        title: selection.length === 1 ? "¿Aprobar este registro?" : `¿Aprobar los ${selection.length} registros?`,
        text: `Certificaciones: ${certs}. Habilidades: ${skills}. Cada aprobación quedará registrada a tu nombre.`,
        confirmText: "Confirmar aprobación",
      });
      if (!confirmed || !current.current) return;
      setResult(null);
      setProgress({ completed: 0, total: selection.length });
      for (const [index, item] of selection.entries()) {
        if (!current.current) break;
        if (!unchanged(current.current, item)) {
          summary.failures.push({ item, reason: "El registro cambió. Vuelve a revisarlo." });
        } else {
          try {
            const verify = item.kind === "cert" ? verifyUserCertification : verifyUserSkill;
            await verify(item.id, "approved", undefined, { only_if_pending: true });
            summary.approved++;
          } catch (error) {
            const status = error instanceof ApiError ? error.status : undefined;
            if (status === 409 || status === 404) {
              summary.failures.push({ item, reason: "Ya no está pendiente o disponible." });
            } else if (status === 401 || status === 403) {
              summary.failures.push({ item, reason: "No tienes permiso para aprobarlo." });
            } else if (error instanceof TypeError || error instanceof DOMException && error.name === "TimeoutError"
              || (status !== undefined && [408, 429, 500, 502, 503, 504].includes(status))) {
              summary.failures.push({ item, reason: "No se confirmó la aprobación." });
              retry.push(item);
            } else {
              summary.failures.push({ item, reason: "No se pudo aprobar. Revisa la solicitud." });
            }
          }
        }
        setProgress({ completed: index + 1, total: selection.length });
      }
      // Un único refresco recoge también decisiones simultáneas de otro revisor.
      await refresh();
      setSelected(retry);
      setResult(summary);
    } finally {
      setProgress(null);
      setBusy(false);
      locked.current = false;
    }
  }

  return { busy, progress, result, selection, marked, choose, toggle, discard, approve };
}

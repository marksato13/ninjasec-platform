"use client";

import { useIsFetching, useQuery } from "@tanstack/react-query";
import { Layers, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getArchitectureModels, getClients, getMisMenus } from "@/lib/api";
import { useMiAcceso } from "@/lib/hooks/use-mi-acceso";
import { QK } from "@/lib/query-keys";
import { ApiError } from "@/lib/session-expired";
import { ModelBrowser } from "./model-browser";

export default function ArchitecturePage() {
  const { cargado, nivelDeRuta } = useMiAcceso();
  const checking = useIsFetching({ queryKey: QK.myAccess() });
  const menus = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, staleTime: 60_000, retry: false });
  if (menus.isPending || (!cargado && checking > 0)) return <p role="status">Verificando tus permisos…</p>;
  if (menus.isError || !cargado) return (
    <div className="state-panel stack-row" role="alert">
      No se pudieron comprobar tus permisos de arquitectura.
      <Button variant="secondary" onClick={() => window.location.reload()}>Reintentar</Button>
    </div>
  );

  const { staff, blocked, role } = menus.data;
  function canRead(path: string) {
    const level = nivelDeRuta(path);
    return (level === "read" || level === "write") && staff?.includes(path) === true
      && !blocked.some(prefix => path === prefix || path.startsWith(prefix + "/"));
  }
  if (!["super_admin", "admin", "collaborator"].includes(role) || !canRead("/dashboard/architecture")) {
    return <p className="state-panel" role="alert">Arquitectura empresarial no está disponible para tu perfil.</p>;
  }

  const scope = JSON.stringify([role, QK.navMe()]);
  return <ArchitectureList key={scope} scope={scope} canReadClients={canRead("/dashboard/clients")} />;
}

function ArchitectureList({ scope, canReadClients }: { scope: string; canReadClients: boolean }) {
  const models = useQuery({
    queryKey: [...QK.architectureModels(), scope], queryFn: getArchitectureModels, retry: false,
  });
  const loadNames = canReadClients && models.isSuccess && models.data.length > 0;
  const clients = useQuery({
    queryKey: [...QK.clients(), "architecture", scope], queryFn: getClients, enabled: loadNames, retry: false,
  });
  const refreshing = models.isFetching || (loadNames && clients.isFetching);
  function refresh() {
    void models.refetch();
    if (loadNames) void clients.refetch();
  }

  return (
    <section className="page-stack">
      <div className="section-heading">
        <h2>Arquitectura empresarial</h2>
        <Button variant="secondary" loading={refreshing} onClick={refresh}>
          <RefreshCw size={16} aria-hidden="true" />
          {refreshing ? "Actualizando…" : models.isError ? "Reintentar" : "Actualizar"}
        </Button>
      </div>

      {models.isPending && <p role="status">Cargando modelos de arquitectura…</p>}
      {models.isError && (
        <p className="state-panel" role="alert">
          {models.error instanceof ApiError && models.error.status === 403
            ? "No tienes permiso para consultar los modelos de arquitectura."
            : "No se pudieron cargar los modelos de arquitectura. Vuelve a intentarlo."}
        </p>
      )}
      {models.isSuccess && (models.data.length === 0 ? (
        <EmptyState icon={Layers} title="No hay modelos disponibles"
          description="Cuando el equipo registre un modelo para tus clientes, podrás consultar sus capas aquí." />
      ) : (
        <>
          {loadNames && clients.isError && (
            <div className="state-panel stack-row" role="alert">
              No se pudieron cargar los nombres de los clientes. Se muestran sus identificadores.
              <Button variant="ghost" loading={clients.isFetching} onClick={() => void clients.refetch()}>
                Reintentar
              </Button>
            </div>
          )}
          <ModelBrowser models={models.data} clients={loadNames && clients.isSuccess ? clients.data : []} />
        </>
      ))}
    </section>
  );
}

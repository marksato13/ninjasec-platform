"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";

import { getProjectWorkOrders } from "@/lib/api/work-orders";
import { QK } from "@/lib/query-keys";
import { ORDEN } from "./etiquetas";
import { isWorkOrdersForbidden, LoadError, retryWorkOrders } from "./work-order-query-state";
import s from "./ordenes.module.css";

export function ProjectWorkOrders({ projectId, portal = false }: { projectId: number; portal?: boolean }) {
  const validId = Number.isInteger(projectId) && projectId > 0;
  const orders = useQuery({
    queryKey: QK.projectWorkOrders(projectId),
    queryFn: ({ signal }) => getProjectWorkOrders(projectId, signal),
    enabled: validId,
    retry: retryWorkOrders,
  });

  if (!validId || isWorkOrdersForbidden(orders.error)
    || (portal && orders.isSuccess && !orders.data.length)) return null;

  return (
    <section className={`panel ${s.relatedPanel}`}>
      <div className={s.relatedHeading}><h3>Órdenes de trabajo</h3></div>
      {orders.isError ? (
        <LoadError message="No se pudieron cargar las órdenes del proyecto." retry={() => orders.refetch()} pending={orders.isFetching} />
      ) : orders.isPending ? <p>Cargando órdenes…</p>
        : orders.data.length ? (
          <ul role="list" className={s.relatedList}>
            {orders.data.map(({ id, number, title, status }) => (
              <li key={id}>
                <Link className={`${s.relatedLink} ${s.orderLink}`} href={`${portal ? "/portal" : "/dashboard"}/work-orders/${id}`}>
                  <span className={s.orderTitle}><ClipboardList size={16} aria-hidden="true" /> <span>{number}: {title}</span></span>
                  <span className={s.orderStatus}>{ORDEN[status]?.texto ?? status}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p>No hay órdenes enlazadas. Se enlazan desde «Elegir proyectos» en el detalle de una orden.</p>}
    </section>
  );
}

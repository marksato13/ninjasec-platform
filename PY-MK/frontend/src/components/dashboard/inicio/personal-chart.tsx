"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import s from "./personal.module.css";

type Group = {
  label: string;
  count: number;
  tone: "primary" | "warning" | "success" | "muted";
};

export function PersonalChart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={s.chart} aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** Cada barra reparte el total de una sola fila. La leyenda conserva también los ceros. */
export function Breakdown({
  href, label, groups, empty, detail,
}: {
  href: string;
  label: string;
  groups?: Group[];
  empty: string;
  detail?: string;
}) {
  const total = groups?.reduce((sum, group) => sum + group.count, 0);
  return (
    <Link className={s.row} href={href} prefetch={false}>
      <span>
        <span className={s.label}>
          <strong>{label}</strong>
          {total !== undefined && <b><span className="sr-only">Total </span>{total}</b>}
        </span>
        {detail && <span className={s.detail}>{detail}</span>}
      </span>
      {groups && total ? (
        <span className={s.distribution}>
          <span className={s.track} aria-hidden="true">
            {groups.filter(group => group.count > 0).map(({ label, count, tone }) => (
              <span key={label} style={{ flex: count, backgroundColor: `var(--${tone})` }} />
            ))}
          </span>
          <span className={s.legend}>
            {groups.map(({ label, count, tone }) => (
              <span key={label}>
                <i aria-hidden="true" style={{ backgroundColor: `var(--${tone})` }} />
                {label} <b>{count}</b>
              </span>
            ))}
          </span>
        </span>
      ) : <span className={s.detail}>{empty}</span>}
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

export function QueryNotice({ name, query }: {
  name: string;
  query: { isPending: boolean; isError: boolean; isFetching: boolean; refetch: () => Promise<unknown> };
}) {
  if (query.isPending) return <p className={s.notice} role="status">Cargando {name}…</p>;
  if (!query.isError) return null;
  return (
    <div className={s.notice} role="alert">
      No se pudo cargar {name}.
      <button className="button button-secondary button-sm" type="button" disabled={query.isFetching}
        onClick={() => void query.refetch()}>Reintentar</button>
    </div>
  );
}

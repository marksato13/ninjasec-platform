"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Flag, Target } from "lucide-react";
import { useState } from "react";

import { getMe } from "@/lib/api";
import { getGoals, updateGoal, type Metric } from "@/lib/api/dashboard-goals";
import { useModo, type Modo } from "@/lib/modo";
import { QK } from "@/lib/query-keys";
import s from "./goal.module.css";

type Props = {
  metric: Metric;
  label: string;
  value: number | null | undefined;
  direction: "min" | "max";
};

export function Goal(props: Props) {
  const { metric } = props;
  const mode = useModo();
  const profile = useQuery({ queryKey: QK.me(), queryFn: getMe });
  if (!profile.isSuccess) return null;
  const { id, organization_id, role } = profile.data;
  const scope = metric === "dev" || metric === "sec" ? metric :
    ["work", "client", "partner"].includes(metric) ? "todo" : mode;
  const queryKey = QK.dashboardGoals(organization_id, id, role);
  return <PersonalGoal key={[...queryKey, metric, scope].join("/")} {...props} scope={scope} queryKey={queryKey} />;
}

function PersonalGoal({ metric, scope, label, value, direction, queryKey }: Props & {
  scope: Modo;
  queryKey: ReturnType<typeof QK.dashboardGoals>;
}) {
  const client = useQueryClient();
  const goals = useQuery({ queryKey, queryFn: ({ signal }) => getGoals(signal), retry: false });
  const [draft, setDraft] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: updateGoal,
    onSuccess: async () => {
      setDraft(null);
      await client.invalidateQueries({ queryKey });
    },
  });
  if (goals.isError) return <div className={s.row} role="alert">
    No se pudo consultar tu meta. <button type="button" className="button" onClick={() => goals.refetch()}>Reintentar</button>
  </div>;
  if (!goals.isSuccess) return <p role="status" className={s.row}>Consultando tu meta…</p>;
  const target = goals.data.find(item => item.metric === metric && item.scope === scope)?.target ?? null;
  const maximum = direction === "max";
  const gap = value != null && target != null ? (maximum ? value - target : target - value) : null;
  const valid = draft !== null && /^[0-9]{1,6}$/.test(draft);
  const line = scope === "dev" ? "Ninja Dev" : scope === "sec" ? "Ninja Sec" : "";
  const save = (next: number | null) => mutation.mutate({ metric, scope, target: next });
  return <section aria-label="Meta personal" className={s.row}>
    <div className={s.title}>
      <Target size={24} aria-hidden="true" />
      <div>
        <span>Meta personal{line && ` · ${line}`}</span>
        <strong>{label}</strong>
      </div>
    </div>
    <div className={s.result} role="status">
      <span>{value == null ? "Sin lectura" : `Actual ${value}`}
        {target != null && ` · ${maximum ? "Máximo" : "Mínimo"} ${target}`}</span>
      {gap != null && (gap <= 0
        ? <strong className={s.success}><CheckCircle2 size={16} aria-hidden="true" /> Meta cumplida</strong>
        : <strong><Flag size={16} aria-hidden="true" /> {maximum ? `${gap} por encima del límite` : `Faltan ${gap}`}</strong>)}
    </div>
    {draft === null ?
      <button type="button" className="button button-secondary" disabled={mutation.isPending} onClick={() => setDraft(target?.toString() ?? "")}>
        {target == null ? "Definir meta" : "Editar meta"}
      </button> :
      <form onSubmit={event => { event.preventDefault(); if (valid) save(Number(draft)); }}>
        <label>{maximum ? "Máximo" : "Mínimo"}
          <input type="text" value={draft} inputMode="numeric" required maxLength={6} pattern="[0-9]{1,6}"
            onChange={event => setDraft(event.target.value)} />
        </label>
        <button className="button button-primary" disabled={!valid || mutation.isPending} type="submit">Guardar</button>
        <button className="button" disabled={mutation.isPending} type="button"
          onClick={() => { setDraft(null); mutation.reset(); }}>Cancelar</button>
        {target != null && <button type="button" className="button button-ghost" disabled={mutation.isPending}
          onClick={() => save(null)}>Quitar meta</button>}
        {!valid && draft.length > 0 && <span role="alert">Ingresa un entero de 0 a 999999.</span>}
        {mutation.isError && <span role="alert">No se guardó tu meta. Verifica tu acceso e inténtalo otra vez.</span>}
      </form>}
  </section>;
}

"use client";

import { useState, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { confirmApprove } from "@/lib/alerts";
import {
  confirmProfitAgreement, createProfitAgreement, getProjectProfit,
  type AllianceProject, type ProfitAgreement,
} from "@/lib/api/alliances";
import { QK } from "@/lib/query-keys";
import { profitAgreementSchema, type ProfitFormValues } from "@/lib/validation";
import styles from "./project-alliances.module.css";

type Partner = { id: number; name: string };
const decimal = { inputMode: "decimal", required: true, pattern: "[0-9]{1,11}([.,][0-9]{1,2})?" } as const;
const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("es-PE", { style: "currency", currency }).format(minor / 100);

function Field({ title, error, children }: { title: string; error?: string; children: ReactNode }) {
  return <label>{title}{children}{error && <span role="alert" className="form-error">{error}</span>}</label>;
}

function AgreementForm({ partners, projectId, saved, close }: {
  partners: Partner[]; projectId: number; saved: () => Promise<void>; close: () => void;
}) {
  const emptyShare = { partner_id: "", contribution_minor: "0", basis_points: "0" };
  const { register, control, handleSubmit, setValue, formState: { errors } } = useForm<ProfitFormValues, unknown, ProfitAgreement>({
    resolver: zodResolver(profitAgreementSchema),
    defaultValues: { period: "", currency: "PEN", rule: "percent", income_minor: "", costs: [],
      shares: [{ ...emptyShare, partner_id: String(partners[0].id), basis_points: "100" }] },
  });
  const shares = useFieldArray({ control, name: "shares" });
  const costs = useFieldArray({ control, name: "costs" });
  const rule = useWatch({ control, name: "rule" });
  const currency = useWatch({ control, name: "currency" });
  const selected = useWatch({ control, name: "shares" });
  const participants = partners.filter((p) => selected.some((s) => s.partner_id === String(p.id)));
  const create = useMutation({
    mutationFn: (agreement: ProfitAgreement) => createProfitAgreement(projectId, agreement),
    onSuccess: async () => { await saved(); close(); },
  });
  const options = (list: Partner[]) => list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>);

  return (
    <form className={styles.forms} onSubmit={handleSubmit((data) => create.mutate(data))}>
      <fieldset disabled={create.isPending}>
        <legend>Nuevo acuerdo de reparto</legend>
        <div className={styles.fields}>
          <Field title="Periodo" error={errors.period?.message}><input type="month" required {...register("period")} /></Field>
          <Field title="Moneda"><select {...register("currency")}><option>PEN</option><option>USD</option></select></Field>
          <Field title={`Ingreso del periodo (${currency})`} error={errors.income_minor?.message}>
            <input {...decimal} {...register("income_minor")} />
          </Field>
          <Field title="Regla de reparto"><select {...register("rule", { onChange: (event) => {
            if (event.target.value === "contributions") shares.fields.forEach((_, i) => setValue(`shares.${i}.basis_points`, "0"));
          } })}>
            <option value="percent">Por porcentaje pactado</option><option value="contributions">Proporcional a los aportes</option>
          </select></Field>
        </div>
        <h5>Participación de los aliados</h5>
        {shares.fields.map((item, index) => (
          <div key={item.id} className={styles.fields}>
            <Field title="Aliado" error={errors.shares?.[index]?.partner_id?.message}>
              <select required {...register(`shares.${index}.partner_id`)}><option value="">Selecciona un aliado</option>{options(partners)}</select>
            </Field>
            <Field title={`Aporte (${currency})`} error={errors.shares?.[index]?.contribution_minor?.message}>
              <input {...decimal} {...register(`shares.${index}.contribution_minor`)} />
            </Field>
            {rule === "percent" && <Field title="Participación (%)" error={errors.shares?.[index]?.basis_points?.message}>
              <input {...decimal} {...register(`shares.${index}.basis_points`)} />
            </Field>}
            {shares.fields.length > 1 && <button type="button" className="button button-ghost" onClick={() => shares.remove(index)}>Quitar participante</button>}
          </div>
        ))}
        {shares.fields.length < Math.min(partners.length, 100) && <button type="button" className="button button-ghost"
          onClick={() => shares.append({ ...emptyShare, partner_id: String(partners.find((p) => !participants.includes(p))!.id) })}>Añadir participante</button>}
        <h5>Costos del periodo</h5>
        {costs.fields.map((item, index) => (
          <div key={item.id} className={styles.fields}>
            <Field title="Referencia" error={errors.costs?.[index]?.reference?.message}>
              <input required maxLength={120} {...register(`costs.${index}.reference`)} />
            </Field>
            <Field title="Aliado del costo" error={errors.costs?.[index]?.partner_id?.message}>
              <select required {...register(`costs.${index}.partner_id`)}><option value="">Selecciona un aliado</option>{options(participants)}</select>
            </Field>
            <Field title={`Costo (${currency})`} error={errors.costs?.[index]?.amount_minor?.message}>
              <input {...decimal} {...register(`costs.${index}.amount_minor`)} />
            </Field>
            <button type="button" className="button button-ghost" onClick={() => costs.remove(index)}>Quitar costo</button>
          </div>
        ))}
        {costs.fields.length < 1000 && <button type="button" className="button button-ghost"
          onClick={() => costs.append({ reference: "", partner_id: String(participants[0]?.id ?? ""), amount_minor: "" })}>Añadir costo</button>}
        {errors.root?.message && <p role="alert">{errors.root.message}</p>}
        {create.isError && <p role="alert">No se pudo guardar el acuerdo. {create.error.message}</p>}
        <div className={styles.actions}>
          <button className="button button-primary" type="submit">{create.isPending ? "Guardando…" : "Guardar borrador"}</button>
          <button className="button button-ghost" type="button" onClick={close}>Cancelar</button>
        </div>
      </fieldset>
    </form>
  );
}

export function ProjectProfit({ projectId, viewerId, manage, assignments }: {
  projectId: number; viewerId: number; manage: boolean; assignments: AllianceProject["assignments"];
}) {
  const [editing, setEditing] = useState(false);
  const client = useQueryClient();
  const queryKey = QK.projectProfit(projectId, viewerId, manage);
  const history = useQuery({
    queryKey,
    queryFn: ({ signal }) => getProjectProfit(projectId, signal),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: manage ? false : 15_000,
  });
  const saved = () => client.invalidateQueries({ queryKey });
  const confirm = useMutation({ mutationFn: (id: number) => confirmProfitAgreement(projectId, id), onSuccess: saved });
  const partnerNames = new Map(assignments.map((item) => [item.partner_id, item.partner_name]));
  const partners = Array.from(partnerNames, ([id, name]) => ({ id, name }));
  const latest = new Map<string, number>();
  for (const record of history.data ?? []) latest.set(record.period, Math.max(record.version, latest.get(record.period) ?? 0));

  return (
    <section className={styles.profit} aria-label="Reparto de utilidades">
      <div className={styles.actions}>
        <h4>{manage ? "Reparto de utilidades" : "Mi historial de reparto"}</h4>
        {manage && partners.length > 0 && !editing && <button type="button" className="button button-ghost" onClick={() => setEditing(true)}>Nuevo acuerdo</button>}
      </div>
      {manage && !partners.length && <p>Asigna un aliado al proyecto para preparar un reparto.</p>}
      {manage && editing && partners.length > 0 && <AgreementForm partners={partners} projectId={projectId} saved={saved} close={() => setEditing(false)} />}
      {history.isPending && <p role="status">Cargando historial…</p>}
      {history.isError && <p role="alert">No se pudo cargar el historial. <button className="button button-ghost" type="button" onClick={() => void history.refetch()}>Reintentar</button></p>}
      {history.isSuccess && !history.data.length && <p>{manage ? "Aún no hay acuerdos de reparto." : "Aún no tienes repartos confirmados."}</p>}
      {history.isSuccess && history.data.map((record) => (
        <article className={styles.period} key={record.id}>
          <header className={styles.actions}><h5>{record.period} · {record.currency}</h5>
            <span>{record.status === "draft" ? "Borrador" : "Confirmado"}{manage && ` · Versión ${record.version}`}</span>
          </header>
          {manage && record.agreement && <p>{record.agreement.rule === "percent" ? "Por porcentaje pactado" : "Proporcional a los aportes"} · Ingreso {money(record.agreement.income_minor, record.currency)}</p>}
          {manage && record.net_minor != null && <p>Resultado neto <strong>{money(record.net_minor, record.currency)}</strong></p>}
          <ul className={styles.rows}>{record.allocations.map((row) => (
            <li key={row.partner_id}>
              <div><strong>{partnerNames.get(row.partner_id) ?? `Aliado #${row.partner_id}`}</strong>
                <p>Aporte {money(row.contribution_minor, record.currency)} · Costos {money(row.cost_minor, record.currency)}</p>
              </div>
              <span className={styles.money}>Reparto <strong>{money(row.payout_minor, record.currency)}</strong></span>
            </li>
          ))}</ul>
          {manage && record.agreement && <details>
            <summary>Condiciones del acuerdo</summary>
            <ul className={styles.rows}>{record.agreement.shares.map((share) => <li key={share.partner_id}>
              <span>{partnerNames.get(share.partner_id) ?? `Aliado #${share.partner_id}`}</span>
              <span>{record.agreement?.rule === "percent" ? `${(share.basis_points / 100).toLocaleString("es-PE")} %` : money(share.contribution_minor, record.currency)}</span>
            </li>)}</ul>
            {record.agreement.costs.map((cost) => <p key={cost.reference}>{cost.reference} · {partnerNames.get(cost.partner_id) ?? `Aliado #${cost.partner_id}`} · {money(cost.amount_minor, record.currency)}</p>)}
          </details>}
          {manage && record.status === "draft" && latest.get(record.period) === record.version && <button className="button button-primary" type="button" disabled={confirm.isPending}
            onClick={async () => {
              if (await confirmApprove({ title: "¿Confirmar el reparto?", text: `El reparto de ${record.period} quedará registrado en el historial de los aliados.`, confirmText: "Confirmar reparto" })) confirm.mutate(record.id);
            }}>{confirm.isPending && confirm.variables === record.id ? "Confirmando…" : "Confirmar reparto"}</button>}
        </article>
      ))}
      {confirm.isError && <p role="alert">No se pudo confirmar el reparto. {confirm.error.message}</p>}
    </section>
  );
}

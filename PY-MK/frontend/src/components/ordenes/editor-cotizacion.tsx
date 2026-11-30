"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";

import { sendQuote, updateQuote, type CotizacionDetalle, type CotizacionInput, type TipoItem } from "@/lib/api";
import { confirmAction, notifyError, notifySuccess } from "@/lib/alerts";
import { diaDeLima, dinero, ITEM } from "./etiquetas";
import s from "./ordenes.module.css";

const IGV = 0.18; // Vista previa: el total que vale es el que devuelve la API.
const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function EditorCotizacion({ q, onCambio }: { q: CotizacionDetalle; onCambio: (q: CotizacionDetalle) => void }) {
  const [items, setItems] = useState(q.items.map(({ kind, description, quantity, unit_price }) => ({ kind, description, quantity, unit_price })));
  const [hasta, setHasta] = useState(q.valid_until);
  const [moneda, setMoneda] = useState(q.currency);
  const [igv, setIgv] = useState(q.items.length === 0 || Number(q.tax) > 0);

  const cuerpo = (): CotizacionInput => ({ items, valid_until: hasta, currency: moneda, with_igv: igv });
  const fallo = (titulo: string) => (e: unknown) => notifyError(titulo, e instanceof Error ? e.message : undefined);
  const guardar = useMutation({
    mutationFn: () => updateQuote(q.id, cuerpo()),
    onSuccess: (v) => { notifySuccess("Borrador guardado"); onCambio(v); },
    onError: fallo("No se pudo guardar"),
  });
  const enviar = useMutation({
    mutationFn: async () => { await updateQuote(q.id, cuerpo()); return sendQuote(q.id); },
    onSuccess: (v) => { notifySuccess("Cotización enviada"); onCambio(v); },
    onError: fallo("No se pudo enviar"),
  });

  const poner = (n: number, cambio: Partial<(typeof items)[number]>) => setItems(items.map((x, k) => (k === n ? { ...x, ...cambio } : x)));
  const subtotal = centavos(items.reduce((t, i) => t + centavos((Number(i.quantity) || 0) * (Number(i.unit_price) || 0)), 0));
  const impuesto = igv ? centavos(subtotal * IGV) : 0;
  const ocupado = guardar.isPending || enviar.isPending;

  async function pedirEnvio() {
    const ok = await confirmAction({
      title: "¿Enviar la cotización?",
      text: `El cliente la verá en su portal por ${dinero(subtotal + impuesto, moneda)}. Después solo se cambia con una versión nueva.`,
      confirmText: "Enviar cotización",
    });
    if (ok) enviar.mutate();
  }

  return (
    <form className="panel entity-form" style={{ display: "grid", gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (ocupado) return;
        const boton = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        if (boton?.value === "enviar") void pedirEnvio();
        else guardar.mutate();
      }}>
      {items.map((i, n) => (
        <div className={s.item} key={n}>
          <label className={s.campo}>
            <span className="muted-small">Tipo</span>
            <select value={i.kind} onChange={(e) => poner(n, { kind: e.target.value as TipoItem })}>
              {Object.entries(ITEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className={`${s.campo} ${s.ancho}`}>
            <span className="muted-small">Descripción</span>
            <input value={i.description} onChange={(e) => poner(n, { description: e.target.value })} maxLength={300} required />
          </label>
          <label className={s.campo}>
            <span className="muted-small">Cantidad</span>
            <input type="number" min="0.01" max="100000" step="0.01" value={i.quantity} onChange={(e) => poner(n, { quantity: e.target.value })} required />
          </label>
          <label className={s.campo}>
            <span className="muted-small">Precio unitario</span>
            <input type="number" min="0" max="10000000" step="0.01" value={i.unit_price} onChange={(e) => poner(n, { unit_price: e.target.value })} required />
          </label>
          <button className="button button-ghost button-icon" type="button" aria-label={`Quitar ítem ${n + 1}`}
            onClick={() => setItems(items.filter((_, k) => k !== n))}>
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      <div className={s.fila}>
        <button className="button button-secondary button-sm" type="button" disabled={items.length >= 100}
          onClick={() => setItems([...items, { kind: "labor", description: "", quantity: "1", unit_price: "0" }])}>
          <Plus size={14} aria-hidden="true" /> Añadir ítem
        </button>
      </div>
      <div className={s.fila}>
        <label className={s.campo}>
          <span className="muted-small">Vigente hasta</span>
          <input type="date" min={diaDeLima()} value={hasta} onChange={(e) => setHasta(e.target.value)} required />
        </label>
        <label className={s.campo}>
          <span className="muted-small">Moneda</span>
          <select value={moneda} onChange={(e) => setMoneda(e.target.value as "PEN" | "USD")}>
            <option value="PEN">Soles</option>
            <option value="USD">Dólares</option>
          </select>
        </label>
        <label className={s.fila}>
          <input type="checkbox" checked={igv} onChange={(e) => setIgv(e.target.checked)} /> Aplicar IGV
        </label>
      </div>
      <div className={s.totales}>
        <span className="muted-small">Vista previa</span>
        <span>Subtotal: {dinero(subtotal, moneda)}</span>
        <span>IGV: {dinero(impuesto, moneda)}</span>
        <strong>Total: {dinero(subtotal + impuesto, moneda)}</strong>
      </div>
      <div className={s.fila}>
        <button className="button button-secondary" type="submit" value="guardar" disabled={ocupado}>Guardar borrador</button>
        <button className="button button-primary" type="submit" value="enviar" disabled={ocupado || items.length === 0}>Enviar cotización</button>
      </div>
    </form>
  );
}

"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";

import { requestPublic } from "@/lib/api/client";
import { etiquetaFuente, leerOrigen } from "@/lib/marketing";

type Motivo = "reunion" | "consulta";

// `fuente` es el valor que ya guardaban las dos páginas anteriores: los leads viejos y nuevos se
// siguen contando juntos.
const MOTIVOS: Record<Motivo, { texto: string; interes: string; fuente: string; enviar: string }> = {
  reunion: { texto: "Agendar una reunión", interes: "Reunión", fuente: "website", enviar: "Solicitar reunión" },
  consulta: { texto: "Hacer una consulta", interes: "Contacto general", fuente: "website-contact", enviar: "Enviar consulta" },
};

const VACIO = { name: "", email: "", company: "", phone: "", interest: "", message: "" };

export function LeadForm() {
  const [motivo, setMotivo] = useState<Motivo>("reunion");
  const [datos, setDatos] = useState(VACIO);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const campo = (clave: keyof typeof VACIO) => ({
    value: datos[clave],
    onChange: (e: { target: { value: string } }) => setDatos((d) => ({ ...d, [clave]: e.target.value })),
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setStatus(null);

    const m = MOTIVOS[motivo];
    try {
      await requestPublic<unknown>("/leads", {
        method: "POST",
        body: JSON.stringify({
          company_name: datos.company || null,
          contact_name: datos.name,
          email: datos.email,
          phone: datos.phone || null,
          interest_area: datos.interest || m.interes,
          message: datos.message || null,
          // Con ?origen=tiktok-03 queda «website:tiktok-03»: así se sabe qué pieza trajo el contacto.
          source: etiquetaFuente(m.fuente, leerOrigen()),
        }),
      });
      setStatus({ kind: "ok", text: "Recibimos tu mensaje. Te escribiremos al correo que nos dejaste." });
      setDatos(VACIO);
    } catch (error) {
      setStatus({
        kind: "error",
        text: error instanceof Error ? error.message : "No se pudo enviar. Revisa tu conexión y vuelve a intentarlo.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="public-form contacto__form" onSubmit={handleSubmit}>
      <fieldset className="opciones">
        <legend>¿Qué prefieres?</legend>
        {(Object.keys(MOTIVOS) as Motivo[]).map((m) => (
          <label key={m} className="opciones__item">
            <input type="radio" name="motivo" value={m} checked={motivo === m} onChange={() => setMotivo(m)} />
            <span>{MOTIVOS[m].texto}</span>
          </label>
        ))}
      </fieldset>
      <label>Nombre completo<input autoComplete="name" required {...campo("name")} /></label>
      <label>Correo<input type="email" autoComplete="email" required {...campo("email")} /></label>
      <label>Empresa (opcional)<input autoComplete="organization" {...campo("company")} /></label>
      <label>Teléfono (opcional)<input type="tel" autoComplete="tel" {...campo("phone")} /></label>
      <label className="contacto__ancho">Área de interés (opcional)<input placeholder="Firewall, auditoría, sistema a medida…" {...campo("interest")} /></label>
      <label className="contacto__ancho">¿Qué necesitas?<textarea rows={5} required {...campo("message")} /></label>
      <div className="contacto__ancho" aria-live="polite">
        {status ? <p className={status.kind === "ok" ? "form-success" : "form-error"}>{status.text}</p> : null}
        {status?.kind === "ok" ? (
          <Image src="/brand/anim/celebra-envio.webp" alt="" width={120} height={120} unoptimized />
        ) : null}
      </div>
      <button className="button button-primary contacto__ancho" type="submit" disabled={loading}>
        {loading ? "Enviando…" : MOTIVOS[motivo].enviar}
      </button>
    </form>
  );
}

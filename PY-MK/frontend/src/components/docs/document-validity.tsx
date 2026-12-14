import { CalendarCheck2, CalendarX2 } from "lucide-react";
import type { ProjectDocItem } from "@/lib/api/docs-api";

// Una fecha de calendario no es un instante UTC. El servidor calcula la vigencia en Lima.
export function dateLabel(day: string) {
  return day.split("-").reverse().join("/");
}

export function DocumentValidity({ doc }: { doc: Pick<ProjectDocItem, "version" | "expires_on" | "expired"> }) {
  const DateIcon = doc.expired ? CalendarX2 : CalendarCheck2;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
      <span className="font-semibold">Versión {doc.version}</span>
      {doc.expires_on ? (
        <span className={`inline-flex flex-wrap items-center gap-1 font-medium ${doc.expired ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>
          <DateIcon size={15} aria-hidden="true" />
          {doc.expired ? "Venció el" : "Vigente hasta el"} <time dateTime={doc.expires_on}>{dateLabel(doc.expires_on)}</time>
        </span>
      ) : <span className="muted-small">Sin vencimiento</span>}
    </div>
  );
}

export function ExpirationField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid min-w-0 gap-1">
      Fecha de vencimiento (opcional)
      <input type="date" className="min-w-0" value={value} onChange={event => onChange(event.target.value)} />
      <span className="muted-small">Incluye el día elegido, hora de Lima. Deja el campo vacío si no vence.</span>
    </label>
  );
}

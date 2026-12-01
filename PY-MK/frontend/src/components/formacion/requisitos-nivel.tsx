import type { Progreso, RequisitoCodigo } from "@/lib/api";

const NOMBRE: Record<RequisitoCodigo, string> = {
  puntos: "Puntos",
  tareas: "Tareas validadas",
  skills: "Habilidades verificadas",
  certificaciones: "Certificaciones vigentes",
};

/** Lo que pide el siguiente nivel y cuánto lleva. */
export function RequisitosNivel({ progreso, de }: { progreso: Progreso; de?: string }) {
  if (!progreso.next_level) return <p className="muted-small" style={{ margin: 0 }}>Está en el nivel más alto.</p>;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {progreso.requirements.map((r) => (
        <li key={r.code}>
          <div className="flex flex-wrap justify-between gap-2">
            <span>{NOMBRE[r.code]}</span>
            <span className="muted-small">
              {r.actual} de {r.meta}
              {r.actual >= r.meta ? ", cumplido" : ""}
            </span>
          </div>
          <progress
            className="block h-2 w-full appearance-none overflow-hidden rounded-full border border-solid border-[color:var(--line-active)] bg-transparent [&::-moz-progress-bar]:bg-[color:var(--primary)] [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-[color:var(--primary)]"
            max={r.meta}
            value={Math.min(r.actual, r.meta)}
            aria-label={`${NOMBRE[r.code]}${de ? ` de ${de}` : ""}`}
          />
        </li>
      ))}
    </ul>
  );
}

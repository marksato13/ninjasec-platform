import { FlaskConical } from "lucide-react";

/** Los conectores no contactan equipos: sin este aviso sus datos parecen reales. */
export function AvisoSimulado({ children }: { children: React.ReactNode }) {
  return (
    <div className="state-panel flex items-start gap-3 !text-[color:var(--text)]" role="note" style={{ borderColor: "var(--warning)" }}>
      <FlaskConical size={18} aria-hidden="true" className="mt-0.5 shrink-0" style={{ color: "var(--warning)" }} />
      <p className="m-0"><strong>Datos simulados.</strong> {children}</p>
    </div>
  );
}

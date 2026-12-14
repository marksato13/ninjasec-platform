import type { LucideIcon } from "lucide-react";
import { Skeleton } from "./skeleton";

type StatCardProps = {
  icon: LucideIcon;
  label: string;
  value?: number;
  detail: string;
  loading: boolean;
  selected: boolean;
  onClick: () => void;
};

export function StatCard({ icon: Icon, label, value, detail, loading, selected, onClick }: StatCardProps) {
  return (
    <button type="button" className="metric-card panel" aria-pressed={selected} onClick={onClick}>
      <span className="inline-meta"><Icon size={16} aria-hidden="true" />{label}</span>
      {loading ? <Skeleton label={"Cargando " + label} /> : (
        <>
          <strong>{value ?? "—"}</strong>
          <span className="muted-small">{value == null ? "Sin información" : detail}</span>
        </>
      )}
    </button>
  );
}

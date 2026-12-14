"use client";

import { Download, FileSpreadsheet, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ReportRunItem } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { Button } from "./button";
import { IconContainer } from "./icon-container";
import { Skeleton } from "./skeleton";

type ReportCardProps = {
  icon: LucideIcon;
  title: string;
  description: string;
  meta?: { label: string; value: string | number }[];
  children?: ReactNode;
  lastRun?: ReportRunItem | null;
  status: "pending" | "error" | "success";
  onPdf?: () => Promise<void>;
  onXlsx?: () => Promise<void>;
  disabled?: boolean;
};

export function ReportCard({ icon, title, description, meta, children, lastRun, status, onPdf, onXlsx, disabled }: ReportCardProps) {
  const [loading, setLoading] = useState<"PDF" | "Excel" | null>(null);
  const last = lastRun?.finished_at || lastRun?.started_at;
  async function run(action: () => Promise<void>, format: "PDF" | "Excel") {
    if (loading) return;
    setLoading(format);
    try {
      await action();
      notifySuccess(format + " descargado");
    } catch (err) {
      notifyError("No se pudo exportar", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(null);
    }
  }

  return (
    <article className="card report-card">
      <div className="card-header">
        <IconContainer icon={icon} />
        <h3>{title}</h3>
      </div>
      <p className="card-copy">{description}</p>
      {status === "pending" ? <Skeleton label={"Cargando " + title} /> : status === "error" ? (
        <p className="form-error" role="alert">No se pudieron cargar los datos.</p>
      ) : meta ? (
        <dl className="report-metrics">
          {meta.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : children}
      <div className="card-actions">
        <span className="muted-small" role="status">
          {loading ? "Generando " + loading + "…" : last ? (
            <>
              Última exportación <time dateTime={last}>{new Date(last).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima" })}</time>
              {lastRun?.status === "failed" && " (fallida)"}
            </>
          ) : "Última exportación —"}
        </span>
        {onPdf && (
          <Button disabled={disabled || !!loading} loading={loading === "PDF"} onClick={() => run(onPdf, "PDF")}>
            <Download size={18} aria-hidden="true" />Descargar PDF
          </Button>
        )}
        {onXlsx && (
          <Button variant={onPdf ? "secondary" : "primary"} disabled={disabled || !!loading} loading={loading === "Excel"} onClick={() => run(onXlsx, "Excel")}>
            <FileSpreadsheet size={18} aria-hidden="true" />Exportar a Excel
          </Button>
        )}
      </div>
    </article>
  );
}

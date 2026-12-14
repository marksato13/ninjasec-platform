const stamp = new Intl.DateTimeFormat("es-PE", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Lima",
});

export function DateLabel({ value, fallback = "—" }: { value?: string | null; fallback?: string }) {
  if (!value || !Number.isFinite(Date.parse(value))) return <>{fallback}</>;
  const date = new Date(value);
  return <time dateTime={value} title={date.toLocaleString("es-PE", { timeZone: "America/Lima" })}>{stamp.format(date)}</time>;
}

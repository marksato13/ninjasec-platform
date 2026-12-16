import type { OrderReport } from "@/lib/api/work-order-import";

// El motivo recibido puede contener datos del libro. Solo exportamos textos locales.
const reasons = [
  ...["Orden", "Cotización", "RUC", "Moneda", "Importe"].flatMap(field => [
    `Falta el campo ${field}.`,
    `${field} contiene una fórmula. Pega solo valores.`,
    `${field} contiene un valor no válido.`,
  ]),
  "Orden debe ser un código válido de hasta 20 caracteres.",
  "Cotización debe ser un código válido de hasta 20 caracteres.",
  "El RUC debe tener 11 dígitos.",
  "La moneda debe ser PEN o USD.",
  "Orden duplicada en el archivo.",
  "Cotización duplicada en el archivo.",
  "No se pudo identificar una cotización visible y única.",
  "Falta la aprobación registrada del cliente o la conversión de la solicitud.",
  "El RUC no coincide con el cliente de la cotización.",
  "La moneda o el total difieren de la cotización aprobada.",
  "La orden y la solicitud no comparten cliente.",
  "La orden tiene otra referencia de origen.",
  "Referencia ya usada o reservada para la numeración interna OT- de seis o más cifras.",
];

export function correctionLines(rows: OrderReport["rows"]) {
  return rows.flatMap(({ row, status, reason }) => {
    if (status !== "invalid" && status !== "conflict") return [];
    if (!Number.isSafeInteger(row) || row < 1) return [];
    const messages = new Set(reason.split(" · "));
    const safe = reasons.filter(message => messages.has(message));
    if (safe.length < messages.size) {
      safe.push(status === "invalid"
        ? "Revisa los campos y el formato de la fila."
        : "Contrasta la orden con la cotización aprobada.");
    }
    const label = status === "invalid" ? "Por corregir" : "Con diferencias";
    return [`Fila ${row} | ${label} | ${safe.join(" ")}`];
  });
}

export function downloadCorrections(lines: string[]) {
  const link = document.createElement("a");
  const file = new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(file);
  try {
    link.href = url;
    link.download = "incidencias-ordenes.txt";
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

import type { RenewalDevice, RenewalStatus } from "@/lib/api/device-renewal";

export const statusLabels: Record<RenewalStatus, string> = {
  expired: "Fin de vida alcanzado",
  upcoming: "Próximos 6 meses",
  current: "Después de 6 meses",
  unverified: "Sin fecha o aviso válido",
  ambiguous: "Varios modelos posibles",
  unmatched: "Sin coincidencia",
};

const statusOrder = Object.keys(statusLabels) as RenewalStatus[];

export function safeNoticeUrl(value: string | null) {
  if (!value || !/^https?:\/\/[^/]/i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/\.$/, "");
    const authority = value.slice(value.indexOf("//") + 2).split(/[/?#]/, 1)[0];
    if (url.username || url.password || url.port === "0" || /[^a-z0-9.:-]/i.test(authority) ||
        !host.includes(".") || host.endsWith(".localhost") || /\.(?:\d+|0x[0-9a-f]*)$/.test(host) ||
        !host.split(".").every((label) => /^[a-z0-9-]+$/.test(label))) return null;
    return url;
  } catch {
    return null;
  }
}

function row(device: RenewalDevice) {
  const matched = device.status !== "ambiguous" && device.status !== "unmatched";
  const notice = matched ? safeNoticeUrl(device.notice_url) : null;
  const status: RenewalStatus = matched && (!device.eol_date || !notice) ? "unverified" : device.status;
  const hostname = device.hostname.trim();
  return {
    id: device.device_id,
    hostname: !hostname || /^\d+\.\d+\.\d+\.\d+$/.test(hostname) || /[:@]/.test(hostname)
      ? `Equipo #${device.device_id}` : hostname,
    model: [device.brand, device.model].filter(Boolean).join(" ") || "Sin marca ni modelo",
    identification: !matched ? "Modelo sin identificar"
      : device.link_source === "linked" ? "Vinculado al catálogo"
      : device.link_source === "match" ? "Coincidencia por marca y modelo"
      : "Método de identificación no informado",
    status,
    date: matched && status !== "unverified" ? device.eol_date : null,
    notice,
  };
}

export function renewalSummary(devices: RenewalDevice[]) {
  const rows = devices.map(row).sort((a, b) =>
    statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status) ||
    (a.date ?? "").localeCompare(b.date ?? "") || a.hostname.localeCompare(b.hostname, "es", { numeric: true }));
  const totals = statusOrder.map(status => ({ status, count: rows.filter(item => item.status === status).length }));
  return { rows, totals };
}

// Se copia solo el contenido del informe, que React construyó como texto y enlaces validados.
// El documento local se puede imprimir o guardar como PDF sin cargar scripts, fuentes ni imágenes.
export function saveReport(content: HTMLElement, clientId: number, asOf: string) {
  const page = document.implementation.createHTMLDocument("Informe de renovación");
  page.documentElement.lang = "es-PE";
  const encoding = page.createElement("meta");
  encoding.setAttribute("charset", "utf-8");
  const policy = page.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  const viewport = page.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  page.head.prepend(encoding, policy, viewport);
  const style = page.createElement("style");
  style.textContent = `
    body{max-width:960px;margin:auto;padding:24px;font:14px/1.5 system-ui;color:#0f172a;overflow-wrap:anywhere}
    h1{font-size:22px} h4{font-size:18px;margin:0} a{color:#005b85}
    dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}
    dt{font-size:13px} dd{margin:0;font-size:19px;font-weight:600}
    table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:8px;border-bottom:1px solid #cbd5e1}
    tbody th div{color:#475569;font-weight:400;font-size:0.93em}
    thead{background:#f1f5f9} tr,dl{break-inside:avoid}
    @media print{body{font-size:10pt;padding:0} a:after{display:block;content:attr(href);font-size:8pt}}
    @media screen and (max-width:620px){thead{display:none} tr,th,td{display:block} tr{margin-top:18px} td:before{content:attr(data-label) " · ";color:#475569}}
  `;
  page.head.append(style);
  const title = page.createElement("h1");
  title.textContent = page.title;
  page.body.append(title, page.importNode(content, true));
  const blob = new Blob(["<!doctype html>", page.documentElement.outerHTML], { type: "text/html;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `renovacion-${clientId}-${asOf}.html`;
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

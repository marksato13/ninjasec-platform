import type { Cotizacion, Solicitud } from "@/lib/api";

export type Queue = "all" | "new" | "draft" | "review" | "due" | "expired";

// Una pestaña puede seguir abierta después de la medianoche de Lima.
export function quoteStatus(quote: Cotizacion, today: string) {
  return quote.status === "sent" && quote.valid_until < today ? "expired" : quote.status;
}

export function requestQueue(
  requests: readonly Solicitud[], quotes: readonly Cotizacion[],
  today: string, horizon: string,
) {
  const byRequest = new Map<number, Cotizacion[]>();
  for (const quote of quotes) {
    const versions = byRequest.get(quote.request_id) ?? [];
    versions.push(quote);
    byRequest.set(quote.request_id, versions);
  }
  return requests.map((request) => {
    // La vigencia y el contador se calculan sobre la última versión, una vez por solicitud.
    const versions = (byRequest.get(request.id) ?? []).sort((a, b) => b.version - a.version);
    const latest = versions[0];
    const status = latest && quoteStatus(latest, today);
    let queue: Queue | undefined;
    if (request.status === "new") queue = "new";
    else if (request.status === "reviewing" || request.status === "quoted") {
      if (status === "draft") queue = latest.review_pending === true ? "review" : "draft";
      if (status === "expired") queue = status;
      if (status === "sent" && latest.valid_until <= horizon) queue = "due";
    }
    const open = versions.some(q => q.status === "draft" || q.status === "sent");
    return { request, versions, queue, open };
  });
}

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function matchesRequest(
  row: ReturnType<typeof requestQueue>[number], company: string | undefined, search: string,
) {
  const term = normalize(search.trim());
  return !term || [`#${row.request.id}`, row.request.title, company, ...row.versions.map(q => q.number)]
    .some(text => text && normalize(text).includes(term));
}

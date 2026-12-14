import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);

function load(file, fixtures = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL("../src/lib/" + file, import.meta.url), "utf8"), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  compileFunction(outputText, ["require", "exports"])(name => fixtures[name] ?? require(name), exports);
  return exports;
}

const mode = load("modo.ts");
const lines = load("lineas.ts", { "@/lib/modo": mode });
const filters = load("dashboard-filters.ts", { "@/lib/modo": mode, "@/lib/lineas": lines });
const {
  DASHBOARD_LINKS, clientInMode, isActiveClient, isOpenProject, isOpenTicket,
  inReportRange, lineInMode, listMode, listUrl, reportRange, ticketInMode, ticketStats,
} = filters;

const areas = lines.mapaDeAreas([{ id: 1, business_line: "dev" }, { id: 2, business_line: "sec" }]);

test("Inicio enlaza solo clientes activos, proyectos en curso y tickets sin resolver", () => {
  assert.deepEqual(DASHBOARD_LINKS, {
    requests: "/dashboard/services?status=all",
    leads: "/dashboard/leads?status=open",
    clients: "/dashboard/clients?status=active",
    projects: "/dashboard/projects?status=ongoing",
    tickets: "/dashboard/support-tickets?status=unresolved",
  });
  const clients = ["active", "paused", "prospect"].map(commercial_status => ({ commercial_status }));
  assert.deepEqual(clients.filter(isActiveClient), [clients[0]]);
  const projects = ["planning", "active", "paused", "completed", "cancelled", ""].map(status => ({ status }));
  assert.deepEqual(projects.filter(isOpenProject), projects.slice(0, 3));
  const tickets = ["open", "in_progress", "pending", "resolved", "closed", ""].map(status => ({ status }));
  assert.deepEqual(tickets.filter(isOpenTicket), tickets.slice(0, 3));
});

test("Clientes combina proyectos y servicios y mantiene los casos sin línea en ambas vistas", () => {
  const clients = [
    { id: 1, service_families: ["sec"] }, { id: 2, service_families: ["dev"] },
    { id: 3, service_families: [null] }, { id: 4 }, { id: 5, service_families: [] },
    { id: 6, service_families: ["dev", "sec"] }, { id: 7 }, { id: 8 },
  ];
  const projects = [
    { client_id: 2, area_id: 2 }, { client_id: 4, area_id: 1, line_id: 7, line_family: "sec" },
    { client_id: 7, area_id: 1 }, { client_id: 8, area_id: 42 },
  ];
  const ids = clients.map(c => c.id);
  assert.deepEqual(ids.filter(clientInMode(clients, projects, areas, "todo")), ids);
  assert.deepEqual(ids.filter(clientInMode(clients, projects, areas, "dev")), [2, 3, 5, 6, 7, 8]);
  assert.deepEqual(ids.filter(clientInMode(clients, projects, areas, "sec")), [1, 2, 3, 4, 5, 6, 8]);
  assert.deepEqual(ids.filter(clientInMode(clients, undefined, areas, "sec")), [1, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(ids.filter(clientInMode(undefined, projects, areas, "dev")), [1, 3, 5, 6, 7, 8]);
});

test("Tickets prioriza la línea del ticket y usa al cliente solo cuando falta", () => {
  const matchesLine = lineInMode([{ id: 1, family: "dev" }, { id: 2, family: "sec" }], "dev");
  const matchesClient = clientInMode([{ id: 3, service_families: ["sec"] }], [], areas, "dev");
  const tickets = [
    { line_id: 1, client_id: 3 }, { line_id: 2, client_id: 4 }, { client_id: 3 },
    { line_id: null, client_id: 4 }, { line_id: 55, client_id: 3 },
  ];
  assert.deepEqual(tickets.filter(t => ticketInMode(t, matchesLine, matchesClient)), [tickets[0], tickets[3], tickets[4]]);
});

test("El resumen de la bandeja incluye pendientes y cuenta la duración solo al resolver o cerrar", () => {
  const times = { opened_at: "2026-12-14T10:00:00", closed_at: "2026-12-14T06:30:00-05:00" };
  assert.deepEqual(ticketStats([
    { ...times, status: "pending", priority: "critical" },
    { status: "in_progress", priority: "high" },
    { ...times, status: "resolved", priority: "high" },
    { ...times, status: "closed", closed_at: "2026-12-14T13:00:00Z" },
  ]), { total: 4, open_count: 2, closed_count: 2, by_priority: { critical: 1, high: 1 }, avg_resolution_hours: 2.25 });
  assert.equal(ticketStats([]).avg_resolution_hours, null);
});

test("Reportes incluye el último microsegundo de Lima sin incorporar el día siguiente", () => {
  const period = reportRange("2026-12-31", "2026-12-31");
  assert.deepEqual(period, { date_from: "2026-12-31T05:00:00.000000", date_to: "2027-01-01T04:59:59.999999" });
  assert.equal(inReportRange("2026-12-31T04:59:59.999999", period), false);
  assert.equal(inReportRange("2026-12-31T00:00:00-05:00", period), true);
  assert.equal(inReportRange("2027-01-01T04:59:59.999999Z", period), true);
  assert.equal(inReportRange("2027-01-01T05:00:00", period), false);
  assert.equal(inReportRange(null, period), false);
  assert.equal(inReportRange(null, reportRange("", "")), true);
  assert.equal(reportRange("2026-12-14", "2026-12-13"), null);
  assert.equal(reportRange("2026-12-14", "").date_to, undefined);
  assert.equal(reportRange("", "2026-12-14").date_from, undefined);
});

function listFixture(level, blocked, staff = ["/dashboard/projects"]) {
  const calls = [];
  const path = "/dashboard/support-tickets";
  const history = [path + "?status=unresolved&line=dev"];
  const hooks = load("hooks/use-dashboard-list.ts", {
    "@/lib/dashboard-filters": filters,
    "@/lib/modo": { useModo: () => "todo" },
    "@/lib/lineas": lines,
    "@/lib/api": {},
    "@/lib/query-keys": { QK: new Proxy({}, { get: (_, key) => () => key }) },
    "@/lib/hooks/use-mi-acceso": { useMiAcceso: () => ({ cargado: level !== undefined, nivelDeRuta: () => level }) },
    "@tanstack/react-query": {
      useIsFetching: () => 0,
      useQuery: ({ queryKey, enabled = true }) => {
        if (enabled) calls.push(queryKey);
        const data = queryKey === "navMe" ? { blocked, staff } : queryKey === "projects" ? [{ client_id: 9, line_id: 7, line_family: "sec" }] : [];
        return { isSuccess: true, data };
      },
    },
    "next/navigation": {
      useSearchParams: () => new URL(history.at(-1), "https://ninja.test").searchParams,
      usePathname: () => path,
      useRouter: () => ({ push: url => history.push(url) }),
    },
  });
  const list = () => hooks.useDashboardList(["pending", "unresolved"], "open");
  return { list, history, calls, scope: () => hooks.useClientScope([], "dev", list().canReadProjects) };
}

test("Atrás recupera el subconjunto y quitar una línea conserva el estado y la preferencia", () => {
  const { list, history } = listFixture("read", []);
  assert.equal(list().status, "unresolved");
  assert.equal(list().mode, "dev");
  list().setStatus("pending");
  assert.equal(list().status, "pending");
  list().clearLine();
  assert.equal(list().mode, "todo");
  assert.equal(list().status, "pending");
  history.pop();
  history.pop();
  assert.equal(list().status, "unresolved");
  assert.equal(list().mode, "dev");
  assert.equal(listMode("todo", "otra"), "todo");
  assert.equal(listMode("sec", "dev"), "sec");
  assert.equal(listUrl("/dashboard/support-tickets", "ticket=42&status=unresolved&line=dev", "ticket", ""), history[0]);
  history.push("/dashboard/support-tickets?status=invalido");
  assert.equal(list().status, "open");
});

test("Sin acceso a Proyectos el filtro no consulta el módulo ni utiliza datos almacenados", () => {
  for (const [level, blocked] of [["none", []], ["read", ["/dashboard/projects"]], ["write", ["/dashboard"]], [undefined, []]]) {
    const fixture = listFixture(level, blocked);
    assert.equal(fixture.scope().matches(9), true);
    assert.deepEqual(fixture.calls, ["navMe"]);
  }
  const hidden = listFixture("read", [], ["/dashboard/support-tickets"]);
  assert.equal(hidden.scope().matches(9), true);
  assert.deepEqual(hidden.calls, ["navMe"]);
  const allowed = listFixture("read", []);
  assert.equal(allowed.scope().matches(9), false);
  assert.deepEqual(allowed.calls, ["navMe", "projects", "areas"]);
});

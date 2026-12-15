import type { FullConfig, Reporter, Suite } from "@playwright/test/reporter";

// Solo se carga en CI. Las ejecuciones locales filtradas conservan su selección.
export default class PortalChecks implements Reporter {
  private suite?: Suite;

  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite;
  }

  async onEnd() {
    const portal = this.suite?.allTests().filter(t => t.parent.project()?.name === "portal") ?? [];
    const missing = ["@portal-listas", "@portal-cruce"].filter(tag => {
      const tests = portal.filter(t => t.tags.includes(tag));
      return tests.length !== 1 || tests[0].expectedStatus !== "passed" ||
        tests[0].outcome() !== "expected" || tests[0].results[0]?.status !== "passed";
    });
    if (missing.length) {
      console.error("Faltan pruebas de aislamiento aprobadas en el portal", missing.join(", "));
      return { status: "failed" as const };
    }
  }
}

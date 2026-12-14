# Implementación — Módulo Reportes

[Requisitos y accesos](../PLANIFICACION/09-MODULO-REPORTES.md) · Revisión del 14 de diciembre de 2026

---

## Checklist de implementación

### Estructura de la página

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Filtros globales: cliente + rango de fechas | ✅ | `reports/page.tsx` |
| 2 | Cards con icono, gradiente, título, descripción | ✅ | `reports/page.tsx` → `<ReportCard />` |
| 3 | Preview de métricas en cada card | ✅ | `reports/page.tsx` → prop `meta[]` |
| 4 | Spinner durante descarga | ✅ | `reports/page.tsx` → `loadingPdf`/`loadingXlsx` states |
| 5 | Indicador de último reporte generado | ✅ | `reports/page.tsx` → `lastExportAt` y `lastGeneration()` en `report-card.tsx` |
| 6 | Gráfico de hallazgos por severidad (barras CSS) | ✅ | `reports/page.tsx` → panel al final |
| 7 | Color `info` en barras = azul (no verde) | ✅ | `reports/page.tsx` → `sev === "low" ? var(--success) : "#3B82F6"` (corregido) |

### 6 tipos de reporte del documento

| # | Tipo | Estado | Endpoint |
|---|------|--------|---------|
| 8 | Reporte de Seguridad PDF | ✅ | Card "Reporte de Seguridad (PDF)" con select inline de revisión + botón "Descargar PDF" llama `exportSecurityReviewPdf(id)` |
| 9 | Inventario de Activos XLSX | ✅ | `GET /devices/export-xlsx` |
| 10 | Tickets de Soporte XLSX | ✅ | `GET /support-tickets/export-xlsx` |
| 11 | Listado de revisiones Excel | ✅ | `GET /security-reviews/export-xlsx` |
| 12 | **Pipeline Comercial XLSX** | ✅ | `GET /leads/export-xlsx` (nuevo) |
| 13 | Consolidado por cliente | ✅ | `/reports/consolidated-pdf` y `/reports/consolidated-xlsx` |

---

## Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `backend/app/modules/leads/routers/router.py` | Nuevo endpoint `GET /leads/export-xlsx` (admin/super_admin) — genera XLSX con openpyxl, estilo corporativo NinjaSec. **Nuevo:** acepta `date_from`/`date_to` y filtra por `lead.created_at` |
| `frontend/src/lib/api/leads.ts` | Agregado `exportLeadsXlsx(filters?)` con `date_from`/`date_to` opcionales (usa `buildQuery`) |
| `frontend/src/app/(admin)/dashboard/reports/page.tsx` | Tarjetas y consultas por organización, persona, rol, fuentes, líneas y cliente. Se invalida el historial tras generar el archivo. |

---

## Archivos de referencia

| Archivo | Rol |
|---------|-----|
| `frontend/src/lib/api/reports.ts` | `exportConsolidatedReportPdf()`, `exportConsolidatedReportXlsx()`, `getLastExports(clientId)` |
| `frontend/src/lib/api/devices.ts` | `exportDevicesXlsx()` |
| `frontend/src/lib/api/tickets.ts` | `exportSupportTicketsXlsx()` |
| `frontend/src/lib/api/reviews.ts` | `exportSecurityReviewsXlsx()` |
| `backend/app/modules/reports/routers/router.py` | Endpoints consolidados PDF/XLSX |

---

## Pendientes

| # | Pendiente | Razón |
|---|-----------|-------|
| ~~09-P-01~~ | ~~Card "Reporte de Seguridad PDF"~~ | ✅ **Implementado**: nueva card con select de revisiones (filtradas por `clientId` si está set) y botón que llama `exportSecurityReviewPdf(id)`. El endpoint `GET /security-reviews/{id}/pdf` se implementó en el módulo 06 |
| ~~09-P-02~~ | Última generación por tarjeta | ✅ El indicador inicial en almacenamiento local fue sustituido por el historial de 09-P-05. |
| ~~09-P-03~~ | ~~Gráfico de hallazgos sin orden garantizado~~ | ✅ **Implementado** en sesión anterior |
| ~~09-P-04~~ | ~~Filtro de fechas no aplica a Pipeline Comercial~~ | ✅ **Implementado**: backend `GET /leads/export-xlsx` ahora acepta `date_from`/`date_to` y filtra por `lead.created_at`. Frontend pasa los filtros globales `dateFrom`/`dateTo` al `exportLeadsXlsx` |
| ~~09-P-05~~ | Persistir la última generación en el servidor | ✅ Una definición por organización, autor, tipo y cliente, con una ejecución por generación completada. El antecedente #324 corrigió la clave `pipeline`. |

Verificación de la fecha de Oportunidades (09-P-05, 2026-12-03).

- ❌ Falló la comprobación del contrato antes del ajuste: `AssertionError [ERR_ASSERTION]: La tarjeta debe recuperar la fecha persistida al recargar`. La clave usada por la tarjeta produjo `undefined`.
- ✅ Pasó la misma comprobación después del ajuste: `Contrato de Oportunidades: lectura del servidor y actualización inmediata coinciden (pipeline).`
- ✅ Pasó ESLint en la página de reportes con salida `Lint enfocado: 0`.
- ✅ Pasó la compilación de producción con `Compiled successfully in 50s`, `Finished TypeScript in 79s`, `Generating static pages using 13 workers (65/65) in 4.3s` y `Build: 0`.
- ✅ Pasó Gitleaks sobre los cambios preparados con salida `INF no leaks found`.
- ⏭️ Pruebas de backend y navegador sin ejecutar. La corrección se limita a las claves de la tarjeta y se comprobó el contrato con el servidor.

## 09-P-05 · Historial por cliente y origen · 14 de diciembre de 2026

[Registro y consulta](../../PY-MK/backend/app/modules/reports/services/exports.py) · [Pruebas del servidor](../../PY-MK/backend/tests/test_report_export_history.py) · [Pruebas de interfaz](../../PY-MK/frontend/tests/inicio-reportes.mjs)

La generación queda registrada al terminar de construir el archivo. El evento de auditoría y el `ReportRun` se confirman juntos. La API no certifica que alguien haya guardado el archivo en su equipo. No guarda el archivo ni crea rutas ficticias. Para las series históricas sin ejecución se recupera la fecha de auditoría anterior en la consulta general. Los recuentos antiguos sin cliente no se atribuyen a un cliente concreto.

El servidor distingue la plantilla automática de los reportes manuales. La vista de Ninja Dev puede recuperar sus propios tickets y oportunidades sin abrir los reportes manuales de Ninja Sec. Al cambiar de organización, perfil, fuentes o cliente la interfaz separa las consultas.

### Evidencia

- ❌ Prueba inicial del cliente. `+ '/reports/last-exports'` frente a `- '/reports/last-exports?client_id=41'`.
- ❌ La primera prueba del fallo de generación esperaba una excepción en vez del HTTP 500 que devuelve el cliente de pruebas. `Failed: DID NOT RAISE ValueError`.
- ❌ Se reprodujo una omisión en el historial de un administrador solo de Desarrollo. `test_development_admin_reuses_own_global_series_and_only_visible_clients` dio `1 failed, 3 passed, 2 warnings in 7.56s`. Se corrigió el alcance de las definiciones internas.
- ✅ Se ejecutó la selección de backend con SQLite temporal y datos ficticios. Incluye las siete acciones, controles de permisos, otra organización, clientes distintos, fallo del generador, reportes manuales y filtro por línea.

```text
180 passed, 10 warnings in 277.94s (0:04:37)
```

- ✅ Interfaz completa, comprobación de tipos y ESLint sin advertencias.

```text
ℹ tests 256
ℹ suites 0
ℹ pass 256
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 28609.4504
TSC_EXIT=0
ESLINT_EXIT=0
```

- ⏭️ No se ejecutó localmente el build de distribución ni el navegador con la sesión real. La integración del borrador se comprueba en CI. Producción sigue en pausa.

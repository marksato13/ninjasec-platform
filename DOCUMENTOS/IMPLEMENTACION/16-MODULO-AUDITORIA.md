# Implementación — Módulo Auditoría

> Basado en: `PLANIFICACION/16-MODULO-AUDITORIA.md`
> Documentado retroactivamente: 2026-08-05 (módulo ya construido)

---

## Checklist de implementación

### Persistencia

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Modelo `AuditLog` con 7 campos | ✅ | `db/models/audit_log.py` |
| 2 | `organization_id` obligatorio (aislamiento multi-tenant) | ✅ | `audit_log.py` |
| 3 | `user_id` nullable para acciones del sistema | ✅ | `audit_log.py` |
| 4 | `metadata_json` para contexto adicional | ✅ | `audit_log.py` (máx. 1000 chars) |

### Servicio

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 5 | `AuditService.record(org, action, entity_type, entity_id, user_id)` | ✅ | `modules/audit/services/audit_service.py` |
| 6 | Se invoca **después** del commit de la mutación | ✅ | Convención aplicada en todos los módulos |
| 7 | Convención `<dominio>.<verbo>` para `action` | ✅ | ej. `alerts.refresh` |

### Endpoint

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 8 | `GET /audit-logs/` restringido a super_admin y admin | ✅ | `modules/audit/routers/router.py:15` |
| 9 | **Sin endpoint de escritura ni borrado** | ✅ | Verificado: el router solo expone `GET` |
| 10 | Filtro por `entity_type` / `entity_id` | ✅ | `router.py` query params |
| 10.1 | Export PDF/XLSX del audit log | ✅ | `GET /audit-logs/export?format=pdf|xlsx` |
| 10.2 | Export aplica filtros activos | ✅ | `action`, `entity_type`, `entity_id`, `date_from`, `date_to`, `user_id` |
| 10.3 | Política de volumen definida | ✅ | Límite server-side de 5.000 eventos más recientes; header `X-Export-Limit: 5000` |

### Frontend

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 11 | Página `/dashboard/audit` con listado cronológico | ✅ | `(admin)/dashboard/audit/page.tsx` |
| 12 | Enlace profundo desde Usuarios (`?entity_id=`) | ✅ | `(admin)/dashboard/users/page.tsx` → "Ver auditoría" |
| 13 | Oculto en el sidebar para collaborator y client | ✅ | `components/dashboard/sidebar.tsx` |
| 13.1 | Botones de exportación PDF/XLSX | ✅ | `(admin)/dashboard/audit/page.tsx` llama `exportAuditLogs()` con filtros actuales |

### Módulos que alimentan el log

| # | Módulo emisor | Estado |
|---|---------------|--------|
| 14 | Usuarios (alta, cambio de rol, baja) | ✅ |
| 15 | Clientes (alta, edición, eliminación) | ✅ |
| 16 | Revisiones de seguridad (cierre, hallazgos) | ✅ |
| 17 | Alertas (`alerts.refresh`) | ✅ |
| 18 | Aprobaciones (verificación de skills/certs/docs) | ✅ |
| 19 | Postulaciones (cambios de estado y asignaciones) | ✅ |
| 20 | Dispositivos (alta, edición, retiro) | ✅ |

---

## Pendientes detectados

| # | Pendiente | Prioridad | Detalle |
|---|-----------|-----------|---------|
| ~~16-P-01~~ | ~~Exportar a PDF/XLSX~~ | ✅ **Implementado** | Export disponible en PDF y XLSX, con filtros aplicados, límite documentado de 5.000 eventos y pruebas reproducibles de archivos válidos, filtros, volumen alto y cero resultados |
| ~~16-P-02~~ | ~~Filtro por rango de fechas en la UI~~ | ✅ **Implementado** | «Desde» y «Hasta» en la URL, en el listado y en PDF/XLSX. Días completos e inclusivos; un rango invertido muestra un aviso y bloquea listado y exportación. Véase la evidencia de 16-P-02 y 16-P-03. |
| ~~16-P-03~~ | ~~Filtro por usuario autor~~ | ✅ **Implementado** | «Autor» ofrece «Todos» y los usuarios de `getUsers()` por nombre. `user_id` se conserva en la URL y se aplica en listado y PDF/XLSX dentro de la organización. Véase la evidencia de 16-P-02 y 16-P-03. |
| ~~16-P-04~~ | ~~Paginación server-side~~ | ✅ **Implementado** | Navegación anterior/siguiente de 50 eventos con `limit=51` y `offset`, seis filtros en servidor y sin tope fijo de historial. Evidencia debajo. |
| 16-P-05 | Sello de integridad (hash encadenado) | 🟢 Baja | Un `previous_hash` por fila haría detectable cualquier manipulación directa en DB. Valor alto para ISO 27001 A.8.15 |
| 16-P-06 | Registro de IP y user-agent | 🟡 Media | Hoy se sabe quién y qué, no desde dónde |

---

## Cierre de 16-P-01 — Export PDF/XLSX

### Comportamiento implementado

| Aspecto | Trazabilidad |
|---|---|
| Endpoint | `GET /api/v1/audit-logs/export` |
| Autorización | Mismo guard del listado: `super_admin` y `admin` mediante `require_roles(RoleCode.SUPER_ADMIN, RoleCode.ADMIN)` |
| Formato solicitado | Query param obligatorio `format=pdf` o `format=xlsx` |
| Orden | Cronológico descendente por `created_at` y desempate por `id` descendente |
| Multi-tenant | Todas las consultas filtran `AuditLog.organization_id == current_user.organization_id` |
| Nombre de archivo | `auditoria_YYYYMMDD_HHMMSS.pdf` o `auditoria_YYYYMMDD_HHMMSS.xlsx` |
| Resultado vacío | Devuelve archivo válido con encabezados y sin filas de datos; no responde 404 |

### Formatos y columnas

Ambos formatos exportan las mismas 4 columnas para que PDF y XLSX sean comparables:

| Columna | Origen |
|---|---|
| Fecha | `AuditLog.created_at`, formateado como `YYYY-MM-DD HH:MM:SS` |
| Usuario | `User.full_name`; si no hay usuario enlazado usa `Usuario #<id>` o `Sistema` |
| Acción | `AuditLog.action` |
| Entidad afectada | `AuditLog.entity_type` + `#<entity_id>` cuando existe ID |

El XLSX usa una hoja llamada `Auditoría`, encabezado corporativo, anchos fijos, `freeze_panes = "A2"` y autofiltro `A1:D1`.

El PDF usa orientación horizontal A4, título `Registro de auditoría`, tabla con encabezado repetible y filas alternadas para lectura en evidencias impresas.

### Filtros aplicados

Los exports aceptan y aplican los mismos filtros que la UI mantiene activos:

| Filtro | Query param | Semántica |
|---|---|---|
| Acción | `action` | Coincidencia exacta contra `AuditLog.action` |
| Tipo de entidad | `entity_type` | Coincidencia exacta contra `AuditLog.entity_type` |
| ID de entidad | `entity_id` | Coincidencia exacta contra `AuditLog.entity_id` |
| Desde / Hasta | `date_from`, `date_to` | Días completos, ambos extremos inclusive; cada extremo es opcional |
| Autor | `user_id` | Coincidencia exacta contra `AuditLog.user_id` dentro de la organización |

La UI envía solo filtros no vacíos desde `exportAuditLogs(format, filters)`. Los botones `Exportar PDF` y `Exportar XLSX` quedan deshabilitados mientras se genera el archivo para evitar descargas duplicadas.

### Límite y paginación

No se incorporó paginación completa en `16-P-01`; esa necesidad sigue registrada como `16-P-04`.

Para evitar respuestas enormes y consumo excesivo de memoria, el export aplica una política explícita de límite:

- `EXPORT_LIMIT = 5_000`
- se exportan los 5.000 eventos más recientes que cumplen los filtros
- la respuesta incluye `X-Export-Limit: 5000`
- el listado `GET /audit-logs/` valida `limit` entre 1 y 5.000 cuando se solicita

Esta política cubre el entregable E5 sin introducir un flujo de jobs ni almacenamiento temporal.

### Dependencias elegidas

| Dependencia | Uso | Estado |
|---|---|---|
| `openpyxl==3.1.5` | Generación XLSX | Ya existía en `backend/requirements.txt`; se reutiliza |
| `reportlab==4.4.2` | Generación PDF | Ya existía en `backend/requirements.txt`; se reutiliza |

No se agregó motor PDF nuevo. Se reutilizó ReportLab, que ya estaba en la plataforma para reportes consolidados y PDFs de revisiones.

### Evidencia verificable

Pruebas backend agregadas: `PY-MK/backend/tests/test_audit_exports.py`.

Comando reproducible:

```bash
cd PY-MK/backend
PYTHONPATH=. pytest -q tests/test_audit_exports.py
```

Evidencia cubierta por las pruebas:

| Criterio | Validación reproducible |
|---|---|
| PDF válido | `GET /api/v1/audit-logs/export?format=pdf` responde 200, bytes inician con `%PDF-`, terminan en `%%EOF` y pesan más de 1 KB |
| XLSX válido | `openpyxl.load_workbook(BytesIO(response.content), read_only=True)` abre el archivo y verifica encabezados |
| Filtros aplicados | Se insertan dos eventos (`client.created` y `device.updated`), se exporta con `action=client.created&entity_type=client&entity_id=audit-export-match` y solo aparece la fila esperada |
| Grandes volúmenes | La respuesta expone `X-Export-Limit: 5000`; el query de export usa `.limit(EXPORT_LIMIT)` antes de materializar filas |
| Cero resultados | Con `entity_id=does-not-exist`, XLSX conserva solo encabezados y PDF sigue siendo un archivo válido |

Validación esperada en la suite completa:

```bash
cd PY-MK/backend
PYTHONPATH=. pytest -q
```

La validación de frontend queda cubierta por build estándar:

```bash
cd PY-MK/frontend
npm ci
NEXT_PUBLIC_API_URL=/api/v1 npm run build
```

---

## Evidencia de 16-P-02 y 16-P-03

- UI: `PY-MK/frontend/src/app/(admin)/dashboard/audit/page.tsx`. Los filtros se leen de la URL, conservan el enlace por `entity_id` y se eliminan con «Limpiar filtros» sin borrar otros parámetros.
- Cliente: `PY-MK/frontend/src/lib/api/audit.ts`. `getAuditLogs()` envía fecha y autor para filtrar antes del límite del listado; `exportAuditLogs()` los combina con acción, entidad e ID para ambos formatos.
- Navegador local con API simulada: enlace profundo, parámetros del listado y de ambas descargas, rango invertido sin petición de auditoría, rango del mismo día y limpieza de filtros. A 390 px, una columna y ancho de documento de 390 px.
- Prueba de servidor: `PY-MK/backend/tests/test_audit_filtros_fecha_autor.py` cubre días inclusivos, rechazo del rango invertido, filtro por autor, aislamiento por organización y aceptación de filtros por XLSX. La ejecución local se detuvo al cargar `conftest.py`: `AssertionError: Status code 204 must not have a response body` en el router de repositorios de proyectos.

---

## Cierre de 16-P-04 — Navegación del listado (2026-12-02)

Base verificada: `9aaa65e`, rama del worktree `orq/ns-kage-audit-pagina`.

- Página: `PY-MK/frontend/src/app/(admin)/dashboard/audit/page.tsx`.
- Cliente: `PY-MK/frontend/src/lib/api/audit.ts`.
- Se reutiliza exclusivamente el GET existente: `limit=51`, `offset=(page-1)*50`, `action`, `entity_type`, `entity_id`, `date_from`, `date_to`, `user_id`. Se muestran los primeros 50 en el orden del servidor; el registro 51 habilita «Siguiente». No hay total inventado ni tope fijo del historial.
- `page` vive en la URL; cualquier cambio o limpieza de filtros lo elimina de forma atómica. Una página inválida se interpreta como la primera. Una página vacía permite regresar con «Anterior».
- La clave de React Query incluye todos los filtros y el offset. No se reutilizan datos de otra clave como placeholder. Se bloquea la navegación durante la petición; un error permite volver atrás.
- Las opciones mantienen la fuente anterior: consulta independiente de hasta 1.000 eventos con fecha/autor, más el valor seleccionado. No se recalculan desde la página activa. Ese límite afecta solo a las opciones, no a la navegación del historial.
- Cuenta y descripción del gráfico dicen «página actual». La navegación tiene nombre accesible, foco visible y anuncio de página/contador.
- `getAuditLogs(limit?, filters?)` conserva las llamadas existentes, incluido `getAuditLogs(8)` del dashboard; amplía los filtros opcionales con los filtros completos y `offset`.
- PDF/XLSX conservan los seis filtros y la política anterior de 5.000 eventos; no reciben `page`, `offset` ni `limit`.

### Comandos y resultados

Todos los comandos siguientes: **[LAPTOP PowerShell] → lo ejecuto yo**, desde `PY-MK/frontend` dentro de este worktree.

| Comprobación | Estado | Salida textual |
|---|---|---|
| `npm.cmd ci --ignore-scripts --no-audit --no-fund` | ✅ Pasó | `added 466 packages in 1m` (también emitió aviso de deprecación de ESLint 9.39.5) |
| `npx.cmd tsc --noEmit` | ✅ Pasó | Sin salida; código de salida 0. Ejecutado antes y después de la comprobación UI. |
| `npx.cmd eslint "src/app/(admin)/dashboard/audit/page.tsx" "src/lib/api/audit.ts" --max-warnings=0` | ✅ Pasó, tras corregir | Ejecución final sin salida; código de salida 0. El primer intento falló con `react-hooks/preserve-manual-memoization` / `Compilation Skipped: Existing memoization could not be preserved` en las opciones de acción/entidad; se retiraron esas dos memoizaciones. |
| `node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3118` | ✅ Arranque y render pasaron | `Next.js 16.4.6 (Turbopack)`, `Ready in 883ms`, `GET /dashboard/audit 200`. Servidor temporal terminado por el timeout de la herramienta tras la prueba. |
| UI con Playwright MCP `browser_run_code_unsafe` | ✅ Pasó | Aserciones y salida real debajo. API y sesión exclusivamente sintéticas, sin backend real. |
| Build de producción, suite backend y escáneres CI | ⏭️ No se ejecutaron | El encargo exige tipos, ESLint dirigido y UI; no se modificó backend ni dependencias versionadas. |
| Validación del contenido binario real de PDF/XLSX | ⏭️ No se ejecutó | Las descargas de UI usaron una respuesta simulada; se comprobó la solicitud y el nombre de descarga, no la generación backend. |

Playwright simuló 113 registros para páginas inicial/intermedia/final y un conjunto de 1.050 para el límite exacto posterior a 1.000; usó esperas sobre el texto renderizado y aserciones que lanzan error si falla una condición. Salida textual final:

```text
PASS intermediate: page=2, offset=50, rows=50, both controls enabled
PASS final: page=3, offset=100, rows=13, next disabled
PASS previous: page=2, rows=50
PASS filter: page reset, rows=13, options stable
PASS delayed filter: no rows from previous query while loading
PASS beyond 1000: page=21, offset=1000, exact final 50, next disabled
PASS PDF/XLSX: all six filters, no pagination parameters
PASS mobile: 390px, no horizontal overflow
```

Solicitudes de exportación capturadas:

```text
/api/v1/audit-logs/export?format=pdf&action=client.created&entity_type=client&entity_id=43&date_from=2026-12-01&date_to=2026-12-02&user_id=7
/api/v1/audit-logs/export?format=xlsx&action=client.created&entity_type=client&entity_id=43&date_from=2026-12-01&date_to=2026-12-02&user_id=7
```

Incidencias del arnés: primer arranque en segundo plano no persistió (`net::ERR_CONNECTION_REFUSED`); primer mock incompleto del layout produjo `TypeError: Cannot convert undefined or null to object` en `Object.entries(access.menus)` y timeout. Se completó la respuesta sintética de acceso a módulos y se repitió con éxito. No se cambiaron esos componentes. Next.js regeneró `next-env.d.ts`; se restauró su contenido original.

Decisiones conservadoras: tamaño fijo de 50 eventos; se conserva el muestreo anterior de opciones y el límite de exportación. La paginación por offset no ofrece una instantánea estable ante inserciones concurrentes, conforme al contrato GET disponible. Sin commit, push ni PR por instrucción del encargo.

### Verificación en la rama recuperada (2026-12-03)

Se reaplicó la entrega sobre `origin/develop` (`79c260b`) en `fix/auditoria-paginacion-kage`.

| Comprobación | Estado | Salida textual |
|---|---|---|
| `git apply --check` y `git diff --check` | ✅ Pasó | Sin salida; código 0 en ambos. |
| `npm ci --no-audit --no-fund` | ✅ Pasó | `added 467 packages in 1m`; emitió avisos de ESLint deprecado y un script no autorizado. |
| TypeScript y ESLint dirigido | ✅ Pasó | `tsc: código 0` y `eslint focalizado: código 0`. |
| `NEXT_PUBLIC_API_URL=/api/v1 npm run build` | ✅ Pasó | `Compiled successfully in 25.5s`; `Generating static pages using 13 workers (65/65) in 3.4s`; `/dashboard/audit` presente. |
| Playwright, suite backend y escáneres | ⏭️ No se ejecutaron | No se repitió Playwright en esta rama. La entrega original ya registra la prueba de UI. Backend y escáneres quedan para CI. |

---

## Verificación de inmutabilidad

Confirmado por lectura de `modules/audit/routers/router.py`: el router expone solo endpoints `GET` (`/` y `/export`). No hay `POST`, `PUT`, `PATCH` ni `DELETE`. La única vía de inserción es `AuditService`, invocado desde el propio backend.

⚠️ La inmutabilidad se sostiene a nivel de aplicación, no de base de datos. Alguien con acceso directo a PostgreSQL puede alterar la tabla. `16-P-05` cerraría ese hueco.

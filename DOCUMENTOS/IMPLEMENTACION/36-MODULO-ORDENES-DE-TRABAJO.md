# 36 - Módulo de órdenes de trabajo · implementación

Requisitos: [`PLANIFICACION/36`](../PLANIFICACION/36-MODULO-ORDENES-DE-TRABAJO.md).

## Trabajo restante

El [#424](https://github.com/marksato13/ninjasec-platform/pull/424) integró la revisión de gerencia en `develop` (`a10698d`). El [CI posterior](https://github.com/marksato13/ninjasec-platform/actions/runs/49369839142) terminó en `success`. El importador está en revisión.

| Pendiente | Estado | Alcance |
|---|---|---|
| 36-P-07 | Parcial · Importación del Excel | ~~Añadir `clients.tax_id`~~ quedó cubierto por [03-P-07](03-MODULO-CLIENTES.md) en #229. Las [pruebas de alta y edición](../../PY-MK/backend/tests/test_editar_y_relacionar_proyectos.py#L141) verifican el RUC. Importador con vista previa, conciliación por fila y descarga local de incidencias. Pendiente validar el libro definitivo y su carga real. [Evidencia](#verificación-de-36-p-07). |
| ~~36-P-08~~ | Revisión y avisos · integrado en #424 | [Evidencia](#verificación-de-36-p-08). Topes por moneda, revisión independiente, aviso de vencimiento y orden sin asignar. |

## Primera entrega · De la solicitud a la orden cerrada

| Pendiente | Qué | Issue | Carril | Estado |
| --- | --- | --- | --- | --- |
| ~~36-P-00~~ | Validar el diseño | #119 | Mark | ✅ Cerrado el 2026-11-26 |
| ~~36-P-01~~ | Modelos, migración `20261203_01`, `states.py` | #120 | Claude | ✅ Integrado en #129. [Tabla de estados](../../PY-MK/backend/app/modules/work_orders/services/states.py). |
| ~~36-P-02~~ | API con aislamiento por rol, organización y técnico; auditoría; menú | #121 | Claude | ✅ Integrado en #202. [Pruebas del flujo](../../PY-MK/backend/tests/test_work_orders_flow.py) y [de acceso](../../PY-MK/backend/tests/test_work_orders_access.py). |
| ~~36-P-03~~ | Pruebas de la tabla de transiciones, con mutación | [#122](https://github.com/marksato13/ninjasec-platform/issues/122) | Obrero | ✅ Integrado en [#167](https://github.com/marksato13/ninjasec-platform/pull/167) (`678b933`). Verificación en `develop` al pie. |
| ~~36-P-04~~ | Panel del admin: órdenes | #123 | Claude | ✅ Integrado en #204 |
| ~~36-P-05~~ | Solicitudes y editor de cotizaciones | #124 | Claude | ✅ Integrado en #204 |
| ~~36-P-06~~ | «Mis órdenes» del técnico y portal del cliente | #125 | Claude | ✅ Integrado en #204 |

## Evidencia histórica de 36-P-01

| Puerta | Estado |
| --- | --- |
| `PYTHONPATH=. pytest -q` | ✅ 653 pasan, 1 omitida; ❌ 3 de `test_rate_limit_redis.py` fallan porque no hay Redis en el portátil (las excluyen el obrero y la verificación local) |
| `test_alembic_bootstrap.py` contra PostgreSQL 16 efímero | ✅ 2 pasan |
| `alembic downgrade -1` y `upgrade head` | ✅ 5 tablas → 0 → 5 |
| `alembic check` | ✅ «No new upgrade operations detected»: modelo y migración cuadran |
| Mutación de #122 (`return actor in allowed` → `return True`) | ✅ la línea existe una vez y el reemplazo cambia el archivo |

## Verificación de 36-P-03 · 2026-12-08

Sobre `develop` en `0b36810`, se ejecutó [la prueba de transiciones](../../PY-MK/backend/tests/test_work_order_states.py) con pytest y `--noconftest` para aislar la tabla de estados de las fixtures de base de datos.

| Puerta | Estado | Salida |
| --- | --- | --- |
| Tabla de transiciones original | ✅ Pasó | `19 passed in 0.53s` |
| Detección de la mutación en una copia temporal de `states.py` (se sustituyó `return actor in allowed` por `return True`) | ✅ Pasó | `FAILED test_work_order_states.py::test_solo_el_tecnico_asignado_inicia[admin-False]` · `AssertionError: assert True is False` · `1 failed, 1 passed in 0.23s` |
| Suite backend completa | ⏭️ No se ejecutó localmente | La corrección solo afecta al checklist. El resultado histórico de integración figura en los [controles del PR #167](https://github.com/marksato13/ninjasec-platform/pull/167/checks). |

## Comercial · Solicitudes y cotizaciones

| Pendiente | Trabajo | Evidencia |
| --- | --- | --- |
| ~~36-P-10~~ | Revisar versiones y vencimientos por solicitud. Exigir escritura en Órdenes para aprobar desde el panel. | ✅ [Pruebas y alcance](COMERCIAL.md) |

## Verificación de 36-P-08

Base `develop` en `172a744`. La migración `20261221_13` deja ambos topes desactivados. Las cotizaciones enviadas conservan su estado y su versión. La [prueba de la API](../../PY-MK/backend/tests/test_quote_review.py) cubre dos organizaciones, permisos y monedas, cambios de tope, plazos, devolución y reenvío, además de aplicar y revertir la migración sobre datos de ejemplo. El [recorrido Playwright](../../qa/e2e/dashboard/cotizaciones.spec.ts) usa datos sintéticos de bandeja y topes.

| Puerta | Estado | Salida o motivo |
| --- | --- | --- |
| Primer ensayo de la revisión | ❌ Falló | `2 failed, 6 passed, 2 warnings in 15.60s`. `Demasiadas solicitudes. Espera unos minutos antes de volver a intentarlo.` |
| Revisión y avisos, SQLite temporal | ✅ Pasó | `8 passed, 2 warnings in 14.39s`. Se reutilizó la fixture de otra organización sin generar cinco sesiones innecesarias. |
| Regresión de Comercial, avisos, órdenes y permisos | ✅ Pasó | `168 passed, 9 warnings in 138.75s (0:02:18)` |
| Conjunto final de API, incluida conversión a proyecto y bandeja con una consulta | ✅ Pasó | `185 passed, 9 warnings in 109.66s (0:01:49)` |
| Inventario y pruebas de avance | ✅ Pasó | `MODULOS=37 TOTAL=272 CERRADOS=209 ABIERTOS=63 FALTA=23,2 %` · `Ran 5 tests in 0.012s` · `OK` |
| Cambios preparados y Gitleaks | ✅ Pasó | `git diff --cached --check` sin salida, código 0 · `no leaks found` |
| Frontend, suite Node | ✅ Pasó | `ℹ tests 238` · `ℹ pass 238` · `ℹ fail 0` · `ℹ skipped 0` |
| Tipos y ESLint con cero avisos permitidos | ✅ Pasó | `TSC_EXIT=0` · ESLint sin salida, código 0 |
| Compilación limpia, navegador, PostgreSQL completo, auditoría npm, Trivy, Semgrep y OpenAPI | ⏭️ No se ejecutó localmente | El equipo tiene espacio limitado y dependencias reutilizadas. Se delegan las pruebas completas al CI del PR. |
| Despliegue y datos de producción | ⏭️ No se ejecutó | Producción en pausa. |

Al probar la revisión interna, una aprobación de gerencia deja la cotización como borrador. Para generar una orden todavía hay que enviarla y registrar la decisión del cliente. La vista de cotizaciones trae el identificador de la orden con una unión en la consulta, sin una consulta adicional por cada fila.

## Verificación de 36-P-07

El lector y el diálogo se probaron por separado y en el flujo completo. Con frontend-design y webapp-testing se verificó la lectura por fila, el filtro de incidencias y la confirmación en Chrome dentro del [#426](https://github.com/marksato13/ninjasec-platform/pull/426). La API vuelve a contrastar el archivo y los registros al confirmar. Cada importación queda asociada a su organización y deja auditoría y evento interno. La migración `20261221_14` conserva los números internos y añade una referencia externa opcional, única por organización.

| Control | Resultado observado |
| --- | --- |
| ✅ Pasó · pytest, importación, Excel, órdenes, estados, accesos, gerencia y Comercial en SQLite temporal | `101 passed, 2 warnings in 46.07s` |
| ✅ Pasó · pruebas de interfaz en Node | `ℹ tests 244` · `ℹ pass 244` · `ℹ fail 0` · `ℹ skipped 0` |
| ✅ Pasó · TypeScript y ESLint con cero advertencias | `TSC_EXIT=0` · `eslint . --max-warnings 0` terminó con código 0 sin salida |
| ✅ Pasó · nueva prueba de reimportación y revisión del mismo archivo | `ℹ tests 14` · `ℹ pass 14` · `ℹ fail 0` · `ESLint exit 0` |
| ✅ Pasó · lector y conciliación con una diferencia de un céntimo añadida a las regresiones | `31 passed, 2 warnings in 7.38s` |
| ✅ Pasó · Chrome con API y SQLite aislados, orden de S/ 118, cotización desconocida y fila sin importe | `Confirmación: importada 1 de 3, filtro restablecido` · `Excel real en local: 1 orden, 1 referencia, 0 duplicados pending_assignment` |
| ✅ Pasó · Chrome a 390 px tras iniciar sesión en la pestaña de laboratorio. El primer intento en una pestaña sin sesión devolvió `TimeoutError` en el paso de apertura. Se sustituyó la tabla ancha por una ficha por fila en espacios estrechos. | `Chrome móvil, modal y página [365, 365, 390, 390]` · `Revisión móvil por fila [318, 318]` · `Plantilla descargada · filtro móvil correcto` |
| ✅ Pasó · documentación | `Ran 5 tests in 0.010s` · `OK` |
| ⏭️ No se ejecutó · compilación limpia local | Espacio en disco limitado. Verificar la compilación limpia y los controles de seguridad en el CI del PR. |
| ⏭️ No se ejecutó · importación en producción | Producción en pausa. La prueba de lectura del libro anterior detectó 11 filas con datos y 3 con incidencias. Se requiere conciliar el archivo definitivo antes de autorizar una carga. |

Pruebas reproducibles en [test_order_sheet.py](../../PY-MK/backend/tests/test_order_sheet.py), [test_order_import.py](../../PY-MK/backend/tests/test_order_import.py) y [work-order-import.mjs](../../PY-MK/frontend/tests/work-order-import.mjs). El diseño separa revisión y confirmación, muestra el motivo por fila y conserva el resultado cuando se filtra.


### 36-P-07 · Repetición de un libro mixto · 2026-12-16

✅ Pasó `test_reconcile_mixed_workbook_preserves_orders_on_replay` con once filas sintéticas. La vista previa dejó ocho listas y tres observadas. Se simularon un importe vacío, un céntimo de diferencia y una cotización desconocida. Son casos de prueba, no un diagnóstico de las filas del archivo anterior.

| Paso | Resultado |
|---|---|
| Confirmación | Ocho referencias asociadas, cuatro con responsable y cuatro pendientes de asignación. |
| Segunda revisión | Ocho ya registradas, tres observadas y cero listas para importar. |
| Integridad | Se conservaron números internos, estados y personas asignadas. Sin una segunda orden por cotización. |

```text
pytest -q tests/test_order_import.py tests/test_order_sheet.py
32 passed, 2 warnings in 26.29s
```

⏭️ No se ejecutó la carga real. Sigue pendiente conciliar el libro definitivo, obtener conformidad y verificar el respaldo antes de cargarlo.

### 36-P-07 · Descarga local de incidencias · 2026-12-16

En el [diálogo de importación](../../PY-MK/frontend/src/app/(admin)/dashboard/work-orders/import-dialog.tsx), **Descargar incidencias** guarda `incidencias-ordenes.txt` desde la vista previa o el resultado de la importación. Incluye todas las filas «Con diferencias» y «Por corregir», incluso si el filtro las oculta. Cada línea indica el número de fila, el estado y un motivo de una lista fija. Cuando el motivo es desconocido, el TXT sugiere una revisión general. El [generador local](../../PY-MK/frontend/src/app/(admin)/dashboard/work-orders/import-corrections.ts) omite valores de celdas, identificadores y textos libres. Al cambiar de libro se descarta el resultado anterior.

Pruebas sobre `develop` en `b9cf2ea`, solo con datos sintéticos.

| Control | Estado | Salida o motivo |
| --- | --- | --- |
| Dependencias locales con `npm ci --offline --no-audit --ignore-scripts --no-fund` | ✅ Pasó | `added 476 packages in 6m` |
| Primer intento de Node en el entorno restringido | ❌ Falló | `Error: spawn EPERM` |
| [Pruebas del importador](../../PY-MK/frontend/tests/work-order-import.mjs) con `node --test tests/work-order-import.mjs` en la copia aislada | ✅ Pasó | `ℹ tests 10` · `ℹ pass 10` · `ℹ fail 0` · `ℹ skipped 0` · `NODE_EXIT=0` |
| ESLint del diálogo, el generador y las pruebas con `--max-warnings 0` | ✅ Pasó | `ESLINT_EXIT=0` |
| TypeScript con `--noEmit --incremental false` y `git diff --check` | ✅ Pasó | `TSC_EXIT=0` · `DIFF_EXIT=0` |
| Primer inicio de Playwright | ❌ Falló | `BrowserType.launch: Executable doesn't exist` para `chromium_headless_shell-1243` |
| Playwright con Chromium local (revisión 1248), diálogo aislado y respuestas simuladas | ✅ Pasó | `Vista previa filtrada: 1 fila visible, TXT con 2 incidencias exactas, sin solicitudes adicionales` · `Error de descarga y reintento correctos` · `Cambio de libro homónimo, revisión fallida y reintento sin datos anteriores` · `Resultado confirmado: descarga por teclado, 2 incidencias exactas, 0 solicitudes de red` |
| Anchos de 1150, 390 y 320 px en Chromium | ✅ Pasó | `[958, 958, 918, 918]` · `[365, 365, 341, 341]` · `[299, 299, 275, 275]` (ancho visible y de desplazamiento del diálogo y de su contenido) |
| Compilación de Next, suites completas de frontend y backend, controles de seguridad y CI | ⏭️ No se ejecutó | Verificación local acotada al diálogo y al contrato existente. Sin acceso externo ni cambios de API. |
| Validación y carga del libro definitivo | ⏭️ No se ejecutó | El pendiente sigue abierto. Se requiere conciliar el archivo, obtener conformidad y verificar el respaldo antes de cargarlo. |

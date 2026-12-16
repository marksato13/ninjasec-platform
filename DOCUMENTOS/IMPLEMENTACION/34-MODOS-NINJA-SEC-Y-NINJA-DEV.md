# 34 · Modos Ninja Sec y Ninja Dev

[Requisitos](../PLANIFICACION/34-MODOS-NINJA-SEC-Y-NINJA-DEV.md) · Revisión documental de `develop` en `5ec0a0f`, 2026-12-14 (33-P-12).

El panel permite elegir **Todo**, **Ninja Sec** o **Ninja Dev**. El selector cambia la vista dentro del acceso concedido. La configuración de permisos se sigue en el [módulo 37](37-ACCESOS-GRANULARES.md).

## Trabajo restante

Dos de los seis pasos originales tienen alcance parcial. Los identificadores siguen la numeración del plan. El séptimo paso remitía a las herramientas de operación, que se contabilizan en el [módulo 35](35-NINJA-DEV-OPERACION-Y-CLIENTES.md).

| ID | Qué funciona | Qué falta para cumplir el plan |
|---|---|---|
| ~~34-P-02~~ | ✅ [Clasificación por opción](../../PY-MK/backend/app/core/navegacion.py) y [filtro común](../../PY-MK/frontend/src/lib/modo.ts) de la cabecera y el menú. | Cubierto en cinco perfiles y tres modos. |
| 34-P-03 | La [cabecera](../../PY-MK/frontend/src/components/dashboard/topbar.tsx#L88) muestra el [selector](../../PY-MK/frontend/src/components/dashboard/selector-modo.tsx) a administradores con ambas familias. [El modo](../../PY-MK/frontend/src/lib/modo.ts#L29) se guarda en el navegador y funciona en memoria si el almacenamiento está bloqueado. El tema cambia con la línea y la vista «Todo» recupera el tema personal. | Falta decidir el modo inicial del colaborador previsto en el plan. Con una sola familia se mantiene «Todo» para conservar proyectos asignados (#239). |
| 34-P-04 | [Inicio](../../PY-MK/frontend/src/components/dashboard/dashboard-shell.tsx) separa gestión por rol, vista conjunta de Dev y Sec, entregas semanales, ventanas pendientes, despliegues y metas por vista. | Las vulnerabilidades conservan un acceso al detalle por cliente. Falta acordar la unidad de conteo y la vigencia antes de sumar coincidencias. |

## Pasos implementados

| ID | Entrega | Evidencia |
|---|---|---|
| ~~34-P-01~~ | Línea de negocio del área | #42 (`8981505`) y #239 (`963b5a7`). [La clasificación del proyecto](../../PY-MK/frontend/src/lib/lineas.ts#L27) prioriza su línea y usa el área cuando falta la línea. Si no hay clasificación, se muestra en ambos modos. |
| ~~34-P-05~~ | Filtros por modo en Proyectos, Servicios, Clientes y Tickets. Se incluyen servicios vigentes y se conserva la visibilidad de registros sin clasificar. | [Filtro compartido](../../PY-MK/frontend/src/lib/dashboard-filters.ts), [pruebas](../../PY-MK/frontend/tests/dashboard-filters.mjs) y [contratos de cliente](../../PY-MK/backend/tests/test_dashboard_goals.py). |
| ~~34-P-06~~ | Guía Ninja Dev | #43 y #307. La [página de la guía](../../PY-MK/frontend/src/app/%28admin%29/dashboard/ninja-dev/page.tsx#L5) usa `GuiaNinjaDev`. [Las pruebas de menús](../../PY-MK/backend/tests/test_modos_backend.py#L13) cubren la opción de la guía, el grupo Dev y el área de cada servicio. |

Consultar [02-P-08](02-MODULO-DASHBOARD.md) para la validación de esta rama y [Cloud e Infra](../PLANIFICACION/LINEAS-CLOUD-INFRA.md) para la ampliación futura.

## 34-P-03 · Tema automático del panel

Al elegir Ninja Sec o Ninja Dev, el [selector](../../PY-MK/frontend/src/components/dashboard/selector-modo.tsx) aplica el [tema de la línea](../../PY-MK/frontend/src/components/theme/themes.ts) sin guardar ese cambio como preferencia personal. Al volver a «Todo» o salir del panel, reaparece la última elección manual o el tema inicial del sistema. Si se elige «Alto contraste», ambas líneas respetan esa preferencia. Si el navegador impide guardar los cambios, la elección manual se conserva en la pestaña. Con una sola familia sigue vigente la regla de #239.

✅ Pasaron las [pruebas del selector y el menú](../../PY-MK/frontend/tests/sidebar.mjs), los filtros y el sistema de diseño el 2026-12-16. Se ejecutó `node --test tests/sidebar.mjs tests/design-system.mjs tests/dashboard-filters.mjs` desde `PY-MK/frontend`. ESLint revisó los tres archivos de código y pruebas con `--max-warnings 0`. TypeScript revisó el frontend con `tsc --noEmit --incremental false`.

```text
ℹ tests 36
ℹ suites 0
ℹ pass 36
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 48364.1172
TEST_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
```

✅ Pasó la prueba de teclado, recarga, nombre accesible de la paleta, alto contraste y salida del panel con Playwright en Chromium. Se montaron los selectores de modo y tema y el proveedor de temas en una página aislada con preferencias ficticias.

```text
CHROMIUM=159.0.8154.6
MOBILE=390x844 KEYBOARD=OK RELOAD=OK PERSONAL=OK UNMOUNT=OK
HIGH_CONTRAST=OK PALETTE_LABELS=OK
BLOCKED_STORAGE=OK EXTERNAL_REQUESTS=0 ERRORS=0
```

⏭️ No se ejecutaron la compilación completa ni el recorrido con el servidor. La verificación local se limitó a los componentes, sus filtros y los perfiles simulados. El modo inicial del colaborador sigue pendiente.

## Validación de 34-P-03 en el menú

Al salir de un panel con selector, la vista vuelve a «Todo». Así un carnalito que usa el mismo navegador que un administrador con Ninja Sec puede ver sus proyectos Ninja Dev asignados. La preferencia del administrador se conserva. Un filtro de enlace se puede retirar en la lista. Los permisos del servidor siguen siendo los mismos.

✅ Pasó en los [casos del menú](../../PY-MK/frontend/tests/sidebar.mjs) junto con Inicio, Comercial, avisos de órdenes y filtros del panel. El recorrido de alternancia de perfiles usa almacenamiento simulado y contempla un navegador que impide guardar preferencias.

```text
ℹ tests 64
ℹ pass 64
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 4873.001
TS archivos=3 errores=0
ESLINT_EXIT=0
```

✅ El [primer CI del menú](https://github.com/marksato13/ninjasec-platform/actions/runs/49372698422) pasó en el commit `1b23b42`. Verificar de nuevo los controles sobre la última revisión del [#425](https://github.com/marksato13/ninjasec-platform/pull/425).

⏭️ No se ejecutó la prueba con usuarios de producción. La validación está limitada a perfiles de laboratorio.

## 34-P-02 · Menú por línea

Las opciones comunes siguen disponibles dentro de los permisos del perfil. Una clasificación ajena a la familia del usuario no permite abrir el enlace. El selector solo filtra la presentación. Los controles de acceso de la API siguen vigentes. No se muestra un grupo vacío ni se solicita el contador de Formación si su enlace está oculto.

✅ Pasó en SQLite temporal con `test_menu_por_linea.py`, `test_alliance_portal.py` y `test_modulos_por_persona.py`. La suite de interfaz incluye los atajos de Inicio, Reportes y Configuración. Chromium comprobó la barra con datos sintéticos.

```text
================= 74 passed, 4 warnings in 158.97s (0:02:38) ==================
ℹ tests 315
ℹ suites 0
ℹ pass 315
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 52353.307
TSC_EXIT=0
ESLINT_EXIT=0
CHROMIUM=159.0.8154.6
MOBILE=390x844 KEYBOARD=OK REQUESTS=0 ERRORS=0
```

⏭️ No se ejecutó la compilación local completa por espacio insuficiente en disco. El PR ejecuta el build y los controles de seguridad. Producción en pausa.

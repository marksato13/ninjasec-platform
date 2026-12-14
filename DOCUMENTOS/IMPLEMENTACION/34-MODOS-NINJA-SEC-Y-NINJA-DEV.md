# 34 · Modos Ninja Sec y Ninja Dev

[Requisitos](../PLANIFICACION/34-MODOS-NINJA-SEC-Y-NINJA-DEV.md) · Revisión documental de `develop` en `5ec0a0f`, 2026-12-14 (33-P-12).

El panel permite elegir **Todo**, **Ninja Sec** o **Ninja Dev**. El selector cambia la vista dentro del acceso concedido. La configuración de permisos se sigue en el [módulo 37](37-ACCESOS-GRANULARES.md).

## Trabajo restante

Tres de los seis pasos originales tienen alcance parcial. Los identificadores siguen la numeración del plan. El séptimo paso remitía a las herramientas de operación, que se contabilizan en el [módulo 35](35-NINJA-DEV-OPERACION-Y-CLIENTES.md).

| ID | Qué funciona | Qué falta para cumplir el plan |
|---|---|---|
| 34-P-02 | El servidor entrega los menús y las familias de la persona en [`/navigation/me`](../../PY-MK/backend/app/modules/navigation/router.py#L152). La [barra lateral](../../PY-MK/frontend/src/components/dashboard/sidebar.tsx#L263) filtra cada opción por `line`. | El plan pide clasificar cada opción desde el servidor y probar la línea de cada una. Hoy la clasificación visual la define la barra lateral. |
| 34-P-03 | La [cabecera](../../PY-MK/frontend/src/components/dashboard/topbar.tsx#L88) muestra el [selector](../../PY-MK/frontend/src/components/dashboard/selector-modo.tsx#L27) a administradores con ambas familias. [El modo](../../PY-MK/frontend/src/lib/modo.ts#L29) se guarda en el navegador y funciona en memoria si el almacenamiento está bloqueado. | El modo escribe `data-mode` y los temas usan `data-theme`. Quedan pendientes la activación automática del tema y el modo inicial del colaborador previsto en el plan. Con una sola familia se mantiene «Todo» para conservar proyectos asignados (#239). |
| 34-P-04 | [Inicio](../../PY-MK/frontend/src/components/dashboard/dashboard-shell.tsx) separa gestión por rol, vista conjunta de Dev y Sec, entregas semanales, ventanas pendientes, despliegues y metas por vista. | Las vulnerabilidades conservan un acceso al detalle por cliente. Falta acordar la unidad de conteo y la vigencia antes de sumar coincidencias. |

## Pasos implementados

| ID | Entrega | Evidencia |
|---|---|---|
| ~~34-P-01~~ | Línea de negocio del área | #42 (`8981505`) y #239 (`963b5a7`). [La clasificación del proyecto](../../PY-MK/frontend/src/lib/lineas.ts#L27) prioriza su línea y usa el área cuando falta la línea. Si no hay clasificación, se muestra en ambos modos. |
| ~~34-P-05~~ | Filtros por modo en Proyectos, Servicios, Clientes y Tickets. Se incluyen servicios vigentes y se conserva la visibilidad de registros sin clasificar. | [Filtro compartido](../../PY-MK/frontend/src/lib/dashboard-filters.ts), [pruebas](../../PY-MK/frontend/tests/dashboard-filters.mjs) y [contratos de cliente](../../PY-MK/backend/tests/test_dashboard_goals.py). |
| ~~34-P-06~~ | Guía Ninja Dev | #43 y #307. La [página de la guía](../../PY-MK/frontend/src/app/%28admin%29/dashboard/ninja-dev/page.tsx#L5) usa `GuiaNinjaDev`. [Las pruebas de menús](../../PY-MK/backend/tests/test_modos_backend.py#L13) cubren la opción de la guía, el grupo Dev y el área de cada servicio. |

Consultar [02-P-08](02-MODULO-DASHBOARD.md) para la validación de esta rama y [Cloud e Infra](../PLANIFICACION/LINEAS-CLOUD-INFRA.md) para la ampliación futura.

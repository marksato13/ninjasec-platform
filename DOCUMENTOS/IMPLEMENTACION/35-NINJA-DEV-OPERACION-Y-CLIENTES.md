# Implementación - Ninja Dev: operación y gestión de clientes

> [Plan de operación y clientes](../PLANIFICACION/35-NINJA-DEV-OPERACION-Y-CLIENTES.md) · Creado el 2026-11-25 · Revisado en `5ec0a0f` el 2026-12-14 (33-P-12).

Seis de las ocho entregas están integradas en `develop`. Falta el estimador y el mantenimiento depende de una decisión comercial.

## Trabajo pendiente

| ID | Estado | Criterio de cierre |
|---|---|---|
| 35-P-04 | Abierto · Estimador de costos | Tarifas visibles solo para administradores, versión aprobada inmutable y propuesta editable de hitos de pago C3. La cotización desde plantilla de 35-P-06 cubre el documento. |
| 35-P-07 | Bloqueado · Mantenimiento y SLA | Mark debe definir horas incluidas por plan, diferencia entre incidencia y cambio, tiempos de respuesta y tratamiento del exceso. Hasta entonces, el plan de soporte de cada sistema es informativo. |

## Entregas integradas

| ID | Entrega | Evidencia |
|---|---|---|
| ~~35-P-01~~ | Sistemas del cliente y entornos | #53 y #66. [Sistemas](../../PY-MK/frontend/src/app/%28admin%29/dashboard/sistemas/page.tsx), ficha con entornos, pestaña del cliente y [Mis sistemas](../../PY-MK/frontend/src/app/%28portal%29/portal/sistemas/page.tsx). [Pruebas de sistemas](../../PY-MK/backend/tests/test_sistemas_del_cliente.py). |
| ~~35-P-02~~ | Registro de despliegues | #58 y #66. [Despliegues](../../PY-MK/frontend/src/app/%28admin%29/dashboard/despliegues/page.tsx) y bloque de la ficha del sistema. [Pruebas de registro](../../PY-MK/backend/tests/test_registro_de_despliegues.py). |
| ~~35-P-03~~ | Solicitudes de cambio en Tickets | #57 y #68. [Estimar, decidir y convertir en tarea](../../PY-MK/frontend/src/components/tickets/solicitud-cambio.tsx). [Pruebas de solicitudes](../../PY-MK/backend/tests/test_solicitudes_de_cambio.py). |
| ~~35-P-05~~ | Pruebas de aceptación (UAT) | #61, #68 y #248. [Casos, decisión del cliente y cobertura](../../PY-MK/frontend/src/components/uat/pruebas-aceptacion.tsx). [Pruebas de aceptación](../../PY-MK/backend/tests/test_pruebas_de_aceptacion.py). |
| ~~35-P-06~~ | Documentos desde plantilla | #203 creó el [acta de conformidad](../../PY-MK/backend/tests/test_acta_conformidad.py) y #218 incorporó [propuesta, alcance, acta de inicio y cotización](../../PY-MK/backend/tests/test_documentos_desde_plantilla.py). Los documentos se crean como borradores internos. |
| ~~35-P-08~~ | Panel Ninja Dev | #66. [Panel](../../PY-MK/frontend/src/app/%28admin%29/dashboard/panel-dev/page.tsx#L24) con sistemas en producción, vencimientos a 30 días, despliegues fallidos o revertidos, cambios y aceptación de hasta 25 proyectos. |

## Evidencia histórica de integración

Los siguientes resultados corresponden a la implementación original. La conciliación del 2026-12-14 verificó los archivos y los PR en el historial local.

- **35-P-01** · Migración `20261201_01` y 9 pruebas, 3 mutaciones detectadas. El cliente no veía el repositorio, la ubicación de claves, los entornos ocultos ni los despliegues fallidos en PostgreSQL desechable.
- **35-P-02** · Migración `20261201_02` y 7 pruebas, 4 mutaciones detectadas. Al registrar `ok` en `prod` sin checklist se obtuvo `422`. Se comprobó la publicación única del avance «Versión X publicada».
- **35-P-03** · Migración `20261201_03` y 5 pruebas de flujo, garantía, permisos, aislamiento y auditoría, con 3 mutaciones detectadas.
- **35-P-05** · Migración `20261202_01`, 7 pruebas, 4 mutaciones detectadas. Resultado histórico de la suite `605 passed`.

Las cuatro migraciones registraron subida, bajada y nueva subida en PostgreSQL 16, con `alembic check` limpio.

- **35-P-06** · `POST /acceptance-cases/projects/{id}/acta` y `POST /project-docs/from-template`. El equipo revisa el borrador antes de publicarlo. Propuesta y cotización llevan montos y el colaborador no las ve.
- **35-P-08** · Las pruebas `test_menus_por_rol.py` y `test_modos_backend.py` cubren el grupo Ninja Dev.

## Pantallas de 35-P-03 y 35-P-05

Dentro de páginas que ya existían; sin rutas ni entradas de menú nuevas.

| Dónde | Qué |
|---|---|
| Panel · `/dashboard/support-tickets` | Filtro por tipo (incidencias, cambios); en cada fila, insignias de tipo, sistema y fase del cambio o garantía. Crear: tipo y sistema del cliente (obligatorio para un cambio). Detalle de un cambio (`components/tickets/solicitud-cambio.tsx`): estimar o reestimar (admin y colaborador), decisión del cliente con su motivo, convertir en tarea (solo admin: proyecto existente del cliente o nuevo, responsable del equipo) |
| Portal · `/portal/tickets` | «Pedir un cambio» sobre uno de sus sistemas; el cliente ve las horas y aprueba (`confirmApprove`) o rechaza (`askReason`, mínimo 5 caracteres). Las incidencias de un sistema en garantía muestran «En garantía hasta …». **Arreglo:** «Abiertos» pedía solo `open`; un ticket `in_progress` o `pending` (un cambio ya convertido) no salía en ninguna pestaña. Ahora se piden todos y se separan abiertos de `resolved`/`closed` |
| Panel · `/dashboard/projects/[id]` | Pestaña «Aceptación» (`components/uat/pruebas-aceptacion.tsx`): casos con pasos y resultado esperado; añadir, editar, corregir un observado (vuelve a pendiente), subir y bajar; quitar solo admin y no aprobados. Barra de progreso y aviso «Listo para el acta de conformidad» con `ready_for_signoff` |
| Portal · `/portal/projects/[id]` | El mismo componente en modo cliente: «Funciona» o «Observar» (nota de al menos 5 caracteres) según `can_decide`. Si el proyecto no tiene casos, la sección no aparece |

Evidencia (2026-11-25): `tsc` y `eslint` sin errores en los archivos tocados;
`next build --webpack` compila. Recorrido de extremo a extremo con un
Chromium propio sobre PostgreSQL 16 desechable y la API real: el cliente abre
el cambio, el colaborador estima 8 h, el cliente aprueba, el colaborador no ve
«Convertir», el admin lo convierte; el motivo de rechazo de 3 caracteres y la
observación de 2 se bloquean; el equipo añade y reordena un caso; el cliente
aprueba uno y observa otro; el «listo para acta» sale en panel y portal. A
390 px, seis pantallas sin scroll horizontal; ningún diálogo nativo.

### Límites registrados durante la prueba de pantallas del 2026-11-25

- `GET /support-tickets/` no filtra por `kind` ni por varios estados: el
  panel y el portal filtran en el cliente.
- Un cambio puede crearse sin `system_id`; la pantalla lo exige, la API no.
- Un colaborador no recibe los sistemas de un cliente con el que no trabaja:
  la insignia cae a «Sistema #id».

## Reglas de implementación

- Un PR por fila. El backend se fusiona antes que su pantalla.
- Las pantallas reutilizan el cliente API, las query keys y las alertas
  existentes; nunca `alert()` ni `window.confirm`.
- Nada de precios, tarifas ni datos de clientes reales en el repo: es público.

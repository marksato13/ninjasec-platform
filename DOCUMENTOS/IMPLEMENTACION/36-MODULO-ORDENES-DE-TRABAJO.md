# 36 - Módulo de órdenes de trabajo · implementación

Requisitos: [`PLANIFICACION/36`](../PLANIFICACION/36-MODULO-ORDENES-DE-TRABAJO.md).

## Trabajo restante

Revisión documental de `develop` en `5ec0a0f`, 2026-12-14 (33-P-12). La primera entrega está integrada. Quedan dos pendientes.

| Pendiente | Estado | Alcance |
|---|---|---|
| 36-P-07 | Parcial · Importación del Excel | ~~Añadir `clients.tax_id`~~ quedó cubierto por [03-P-07](03-MODULO-CLIENTES.md) en #229. Las [pruebas de alta y edición](../../PY-MK/backend/tests/test_editar_y_relacionar_proyectos.py#L141) verifican el RUC. Falta importar el Excel con informe de duplicados, rechazos y conciliación. |
| 36-P-08 | Abierto · Revisión y avisos | Aplicar el tope de monto con revisión de gerencia (R-08) y avisar de cotizaciones por vencer y órdenes sin asignar. |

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

# Implementación — Módulo Arquitectura Empresarial

> [Plan y alcance](../PLANIFICACION/27-MODULO-ARQUITECTURA-EMPRESARIAL.md) · Creado el 2026-08-05 · Revisado el 2026-12-14 en `5ec0a0f` (33-P-12).

**P1 completa.** La [API de modelos, elementos y relaciones](../../PY-MK/backend/app/modules/architecture/router.py) vuelve a tener una vista de consulta. El PR #56 (`a318aae`) había retirado la página mínima. Se quitó la redirección de esa ruta para abrir la nueva pantalla.

---

## ✅ P1 — Repositorio de arquitectura

| # | Requisito | Estado | Notas |
|---|-----------|--------|-------|
| 1 | Modelo `ArchitectureModel` (baseline/target/transition) | ✅ | `app/db/models/architecture.py` |
| 2 | Modelo `ArchitectureElement` con 5 capas | ✅ | Validación `Literal` en schemas |
| 3 | Modelo `ArchitectureRelationship` con 7 tipos | ✅ | Validación `Literal` en schemas — persistencia básica, **no** valida legalidad de pares según ArchiMate 3.2 (eso es P3) |
| 4 | Migración Alembic | ✅ | `20260809_06_architecture.py` |
| 5 | Campos `source_module` / `source_id` para trazabilidad | ✅ | Persistidos en elementos |
| 6 | `GET/POST/PUT /architecture/models` | ✅ | Router `/architecture` |
| 7 | CRUD de elementos y relaciones | ✅ | Router `/architecture` |
| 8 | ~~Página `/dashboard/architecture` con listado de modelos~~ | ✅ | `/dashboard/architecture` lista modelos por cliente, con identificadores cuando no hay acceso al nombre del cliente. |
| 9 | ~~Vista de listado por capa (tabla, sin lienzo aún)~~ | ✅ | Selector de cinco capas con conteos y tabla por tipo ArchiMate y origen. El cambio de modelo descarta los elementos del anterior. |
| 10 | Versionado: `approved` es inmutable, se crea versión nueva | ✅ | Mutaciones devuelven 409; nueva versión vía POST |

### Evidencia histórica del 2026-08-09, anterior al retiro de la página

- Migración corregida antes de mergear: colisionaba de ID con `20260809_05_audits.py` (issue #24, mergeado un rato antes) — renombrada a `20260809_06` y re-encadenada.
- `created_at`/`updated_at` de `architecture_models` no tenían `nullable=False` en la migración pese a que el modelo los declara obligatorios — corregido; `alembic check` limpio contra un Postgres vacío.
- Tests de persistencia de la propia flota tenían dos bugs reales: no pasaban `organization_id` al crear `ArchitectureModel` ni `model_id` al crear `ArchitectureRelationship` (ambos NOT NULL) — corregidos. Un tercer test comparaba `source_id` como `int` contra una columna `String` — corregido a `str`.
- Verificado manualmente vía API real: crear modelo → aprobar → intentar mutar un modelo aprobado devuelve 409 (regla de inmutabilidad confirmada end-to-end, no solo a nivel de ORM).
- `tsc --noEmit` limpio. Suite completa: 154 passed.

Al recuperar la interfaz, quedan pendientes el formulario de alta de modelos y la adaptación a los temas claro y oscuro. `relationship_type` se persiste y valida como tipo enumerado. La validación de los pares permitidos por ArchiMate 3.2 corresponde a P3.

### Verificación local de 27-P1 · 16 de diciembre de 2026

Solo lectura. La sincronización del inventario y el editor visual siguen pendientes en P2 y P3.

La página usa la habilitación SGSI y el menú de Ninja Sec. Ocultar el módulo también deshabilita su acceso en el servidor.

**✅ Pasó** la selección de pruebas con datos ficticios y SQLite temporal. Desde `PY-MK/backend` se ejecutó `PYTHONPATH=. pytest -q tests/test_architecture_persistence.py tests/test_modulos_por_persona.py tests/test_menus_por_rol.py tests/test_accesos_niveles.py tests/test_navegacion_registro.py tests/test_alcance_por_cliente.py tests/test_menu_por_linea.py`.

```text
============================= test session starts =============================
================ 181 passed, 14 warnings in 348.16s (0:05:48) =================
TEST_EXIT=0 SQLITE_TEMP_REMOVED=True
```

**✅ Pasaron** las pruebas de componentes con `node --test --test-concurrency=2 tests/sidebar.mjs tests/architecture.mjs`, ESLint sobre los archivos modificados y TypeScript sin emitir archivos.

```text
ℹ tests 24
ℹ suites 0
ℹ pass 24
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 18717.1467
NODE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
```

**✅ Pasó** la comprobación en Chromium con respuestas simuladas en memoria.

```text
Chromium OK: 1320px oscuro, 375px claro, selección de capa, capa vacía, cambio de modelo y cliente, actualización sin modelo y recuperación.
exit=0
```

**⏭️ No se ejecutó** el recorrido completo contra un servidor real durante esta prueba local. El CI del PR se consulta por separado.

## ✅ P2 — Sincronización de la capa tecnológica

| # | Requisito | Estado | Mapeo |
|---|-----------|--------|-------|
| 11 | `POST /architecture/models/{id}/sync-technology` | ✅ | Acción desde el modelo y en la API. Solo borradores, con escritura en SGSI y lectura de las fuentes para el administrador. |
| 12 | `Device` tipo `server` → `Node` | ✅ | Usa el identificador del equipo y copia su nombre. |
| 13 | `Device` red → `Device` + `CommunicationNetwork` | ✅ | Los firewalls, routers y switches generan un Device y un CommunicationNetwork con procedencia diferenciada. |
| 14 | `DeviceConnection` → `Association` / `Flow` | ✅ | Importa enlaces con ambos extremos incluidos. VPN, túnel, enlace lógico y flujo se representan como Flow. Los otros enlaces usan Association. |
| 15 | `ClientSite` → `Location` | ✅ | Importa las sedes del cliente del modelo como Location. |
| 16 | `Integration` → `SystemSoftware` | ✅ | Importa integraciones asignadas al cliente como SystemSoftware, sin copiar configuración ni credenciales. |
| 17 | `Service` → `TechnologyService` | ✅ | Importa los servicios asignados al cliente como TechnologyService. Varias asignaciones de un mismo servicio se representan una sola vez. |
| 18 | Advertencia al editar a mano un elemento sincronizado | ✅ | Tecnología muestra un aviso sobre el origen. La API protege los registros sincronizados frente a edición o borrado manual. |
| 19 | Re-sincronización sin duplicar elementos | ✅ | Conserva IDs, cuenta altas y cambios, y registra auditoría solo cuando cambia algo. |

### Verificación de la sincronización del inventario

El cliente del modelo determina el alcance. Si la sede y la integración atribuyen el equipo a clientes distintos, el equipo queda fuera. La operación conserva el contenido manual y no elimina automáticamente registros que dejen de aparecer en la fuente. Se sincroniza el inventario almacenado, sin consultar dispositivos ni proveedores externos.

- ✅ Sincronización, persistencia, aislamiento y permisos con SQLite temporal. `23 passed, 2 warnings in 14.81s`.
- ✅ Migración de ida y vuelta con una relación manual existente. `MIGRACION_SQLITE=ok datos_manual_conservados`.
- ✅ Frontend. `11 tests, 11 pass, 0 fail`. En Chromium, con respuestas simuladas a 1280 y 390 px, pasaron confirmación, cancelación, actualización de la capa, reintento y cambio de cliente.
- ⏭️ PostgreSQL local no se ejecutó porque Docker no estaba activo. El CI del PR comprueba la cadena de migraciones con PostgreSQL efímero.

## ⏳ P3 — Editor visual

| # | Requisito | Estado |
|---|-----------|--------|
| 20 | Lienzo con React Flow (compartido con módulo 23) | ⏳ |
| 21 | Paleta ArchiMate por capa | ⏳ |
| 22 | Arrastrar y soltar elementos | ⏳ |
| 23 | Creación de relaciones tipadas | ⏳ |
| 24 | **Validación de relaciones legales según ArchiMate 3.2** | ⏳ |
| 25 | Filtro de vista por capa | ⏳ |
| 26 | Vista de impacto (qué depende de este nodo) | ⏳ |
| 27 | Confirmación al borrar con conteo de dependencias | ⏳ |

## ⏳ P4 — Gap analysis

| # | Requisito | Estado |
|---|-----------|--------|
| 28 | Modelo `ArchitectureGap` | ⏳ |
| 29 | Comparación baseline vs. target lado a lado | ⏳ |
| 30 | Generación automática de brechas (`new`/`modified`/`eliminated`) | ⏳ |
| 31 | Priorización por valor de negocio y esfuerzo | ⏳ |
| 32 | Validación: target sin baseline no permite comparar | ⏳ |

## ⏳ P5 — Artefactos TOGAF y export

| # | Requisito | Estado |
|---|-----------|--------|
| 33 | Catálogo de elementos exportable | ⏳ |
| 34 | Matriz de relaciones (proceso × aplicación) | ⏳ |
| 35 | Plan de migración con paquetes de trabajo (Fase F) | ⏳ |
| 36 | Export a imagen (PNG/SVG) | ⏳ |
| 37 | Export a ArchiMate Open Exchange (XML) | ⏳ |
| 38 | Importador desde Archi | ⏳ |
| 39 | Export PDF del modelo completo | ⏳ |

---

## Dependencias

| Depende de | Estado | Para qué |
|---|---|---|
| 05 Dispositivos | ✅ | Capa tecnológica (P2) |
| 23 Topología P1 | ✅ | [React Flow disponible](23-MODULO-TOPOLOGIA.md) para el editor de P3 |
| 03 Clientes | ✅ | Eje del modelo |
| 25 Riesgos | 🟡 | El registro de riesgos está disponible. Falta vincularlo al plan de migración de P5. |

---

## 🎓 Alineación académica

| Fase | Entregable del curso | Peso |
|---|---|---|
| P1 | U1 — Modelo base | **25%** |
| P4 | U2 — Modelo TOGAF completo | **45%** |

**70% de la nota** del curso Arquitectura Empresarial.

Caso base: **Franco's SAC**, donde la Fase D del ADM ya está implementada en el proyecto ITI y `PLAN_MIGRACION_ORGANIZACION.md` cubre la Fase F. Buena parte del contenido ya existe — falta modelarlo formalmente.

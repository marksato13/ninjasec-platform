# Backlog global — qué está implementado y qué falta

> Vista única de los 30 módulos. Verificado contra el código el **2026-08-06**.
> Corte original: **2026-08-06, tras cerrar la Tanda 0** (6 pendientes, 37 tests nuevos).
> Última actualización: **2026-12-02**, conciliación de cierres con los checklists.
> Los detalles de cada pendiente viven en el archivo del módulo; aquí solo está el índice.

**Convención de ID:** `NN-P-NN` = módulo · pendiente. Es único en todo el proyecto.
Un pendiente resuelto se tacha en su archivo y se anota la evidencia — nunca se borra.

---

## 1. Estado por módulo

| # | Módulo | Estado | Abiertos (hist.) | 🔴 (hist.) | Nota |
|---|--------|--------|:--------:|:--:|------|
| 01 | Roles y accesos | ✅ Operativo | 0 | – | Multi-tenancy documentado aquí |
| 02 | Dashboard | ✅ Operativo | 2 | 0 | Las dos mejoras registradas ya se cerraron; ver sección 4 |
| 03 | Clientes | ✅ Operativo | 0 | – | `03-P-06` cerrado el 2026-08-06. [~~03-P-08~~ Proyectos del cliente](03-MODULO-CLIENTES.md#verificación-de-03-p-08) |
| 04 | Integraciones | ✅ Operativo | 0 | – | |
| 05 | Dispositivos | ✅ Operativo | 1 | 0 | |
| 06 | Revisiones de seguridad | ✅ Operativo | 1 | 0 | |
| 07 | Tickets de soporte | ✅ Operativo | 0 | – | |
| 08 | Leads | ✅ Operativo | 1 | 0 | Kanban con arrastre nativo, sin dependencia nueva; ver sección 4 |
| 09 | Reportes | ✅ Operativo | 1 | 0 | |
| 10 | Colaboradores | ✅ Operativo | 1 | 0 | `10-P-06` cerrado el 2026-08-06 |
| 11 | Servicios | ✅ Operativo | 0 | – | `11-P-05` cerrado el 2026-08-06 |
| 12 | Proyectos | ✅ Operativo | 0 | – | `12-P-06` cerrado el 2026-08-06 |
| 13 | Usuarios | ✅ Operativo | 0 | – | |
| 14 | Portal cliente | ✅ Operativo | 0 | – | [~~14-P-05~~ Entregables por revisar](14-PORTAL-CLIENTE.md#verificación-de-14-p-05) |
| 15 | Postulaciones | ✅ Operativo | 5 | 1 | Endpoint público ya con rate limiting |
| 16 | Auditoría | ✅ Operativo | 6 | 1 | |
| 17 | Aprobaciones | ✅ Operativo | 2 | 0 | `17-P-01` y `17-P-02` cerrados el 2026-08-08 |
| 18 | Alertas | ✅ Operativo | 7 | 2 | Umbrales configurables por organización |
| 19 | Documentos | ✅ Operativo | 6 | 1 | Storage local persistente implementado |
| 20 | Configuración | ✅ Operativo | 7 | 3 | Ya tiene escritura de catálogos |
| 21 | Skills y certificaciones | ✅ Operativo | 5 | 0 | |
| 22 | Tareas del portal | ⚠️ **Parcial** | 5 | 1 | Entidad `ProjectTask` y consumo desde el portal; ver sección 4 |
| 23 | Topología | ✅ Visualización operativa | – | – | UI de solo lectura en `/dashboard/devices`; ver sección 6 |
| 24 | Cumplimiento SGSI | ⏳ No iniciado | – | – | Académico |
| 25 | Riesgos | ⏳ No iniciado | – | – | Académico |
| 26 | Auditorías COBIT | ⏳ No iniciado | – | – | Académico |
| 27 | Arquitectura empresarial | ⏳ No iniciado | – | – | Académico |
| 28 | NetDoctor | ⏳ No iniciado | – | – | P3 con puerta de seguridad |
| 29 | Catálogo de equipos | ⏳ No iniciado | – | – | |
| 30 | Integraciones open source | ⏳ No iniciado | – | – | P6 con puerta de seguridad |
| 31 | Hardening técnico automatizado | ✅ P1 resuelto | 0 | – | Evidencia en `31-MODULO-HARDENING-TECNICO.md` |
| 32 | Inventario de vulnerabilidades | 🟡 P1 resuelto | 1 | 0 | `32-P-02`: exposición pasiva vía Shodan |
| 33 | Entrega y automatización | ⏳ Planificado | 11 | 0 | CI/CD seguro, supply chain y agentes |
| 37 | Accesos por persona y por línea | 🟡 Implementado parcialmente | 9 | 4 | 37-P-01 a 37-P-06 integrados en #298; quedan 37-P-07 a 37-P-09. [Checklist 37-P](37-ACCESOS-GRANULARES.md) |

**Nota de consistencia:** la tabla fue creada el 2026-08-06 y los módulos 31-33 se incorporaron el 2026-08-23. Los contadores se conservan como dato histórico: no representan el saldo actual. Para el estado de cada ID, consultar la sección 4 y el checklist del módulo.

---

## 2. ✅ Tanda 0 — cerrada el 2026-08-06

Los seis huecos de integridad y aislamiento. **63 tests pasan** (26 previos + 37 nuevos).

| ID | Qué se hizo | Evidencia |
|---|---|---|
| `20-P-08` | Los tres catálogos filtran por `organization_id`. `Area`/`ProjectType` admiten además globales (`NULL`) | `catalogs/routers/router.py` · 5 tests **verificados contra el código original: fallan sin el fix** |
| `21-P-02` = `17-P-05` | `is_expired`, `days_until_expiry` y `effective_status` derivados en lectura. UI en gris con "vencida" + aviso a 30 días | `certifications/schemas/certification.py` · 5 tests |
| `21-P-01` = `17-P-04` | Editar un campo material de un registro aprobado lo devuelve a `pending` y limpia la verificación | `app/common/verification.py` · 6 tests |
| `15-P-05` | Ventana deslizante en memoria: 5 postulaciones/hora por IP, respeta `X-Forwarded-For` | `app/common/rate_limit.py` · 4 tests |
| `20-P-06` | `POST`/`PUT` de areas y project-types + endpoints `/usage` (cubre también `20-P-07`) | `catalogs/routers/router.py` · 12 tests |
| `20-P-09` | `UniqueConstraint(organization_id, name/slug)` en `Area`, `ProjectType` y `Product` | migración `20260806_01` · 5 tests |

**Límites que quedaron escritos, no ocultos:**

- El rate limiter es **por proceso y en memoria**. Con varios workers el límite efectivo se multiplica, y no frena un ataque distribuido. Migrar a Redis o a Caddy cuando el despliegue crezca.
- En PostgreSQL los `NULL` son distintos entre sí: la unicidad compuesta **no** impide dos catálogos globales homónimos. Los globales vienen del seed. Si algún día se crean por API, hace falta un índice parcial.

---

## 3. Bloqueos históricos ya resueltos

| ID | Pendiente | Qué bloquea |
|---|---|---|
| ~~19-P-01~~ | ~~Sin storage de archivos~~ | Bloqueo histórico de ~~10-P-05~~, ~~15-P-02~~ y ~~21-P-05~~ (adjunto de certificación implementado en `fbb8ef2`). El storage local persistente ya está implementado; ver sección 4. |
| ~~20-P-05~~ | ~~Umbrales hardcodeados~~ | Bloqueo histórico de ~~18-P-02~~; umbrales por organización implementados en `a1ac5e8`. |
| ~~20-P-01~~ / ~~20-P-02~~ | ~~UI de catálogos~~ | Los endpoints de áreas y tipos de proyecto ya están conectados desde `/dashboard/settings`; ver sección 4. |
| ~~G-01~~ / ~~G-02~~ | ~~Alembic no es la fuente de verdad del esquema~~ | Antiguo bloqueante de FASE 2.8; ver el cierre en la sección 5. |

---

## 4. Pendientes y cierres verificados por módulo

### Módulos 01-14 — inventario de la Tanda 0 con cierres verificados

| ID | Pendiente | Naturaleza |
|---|---|---|
| [~~02-P-04~~](02-MODULO-DASHBOARD.md) | ~~Deep-link `?severity=X` en revisiones~~ | ✅ Filtro aplicado en la carga y en el servidor; `test_revisiones_filtro_severidad.py` |
| [~~02-P-05~~](02-MODULO-DASHBOARD.md) | ~~WebSocket en vez de polling 60s~~ | ✅ WebSocket de alertas con polling de respaldo; `test_alerts_websocket.py` |
| [~~05-P-05~~](05-MODULO-DISPOSITIVOS.md) | ~~Filtro por sede en el portal~~ | ✅ Selector de sede conectado al backend; `test_portal_site_filter.py` |
| ~~06-P-05~~ | ~~PDF desde el listado~~ | ✅ Acción «PDF» por revisión (`4068533`); evidencia en [Revisiones](06-MODULO-REVISIONES.md) |
| [~~08-P-02~~](08-MODULO-LEADS.md) | ~~Drag & drop real en el Kanban~~ | ✅ Arrastre nativo HTML5 en `leads/page.tsx`; no hizo falta `@dnd-kit` |
| `09-P-05` | `lastRun` server-side | Hoy en `localStorage`, o sea por dispositivo |
| [~~10-P-05~~](10-MODULO-COLABORADORES.md) | ~~Upload de imagen~~ | ✅ Carga de foto con el storage local de ~~19-P-01~~; sigue admitiendo URL externa |

> El README llamaba a estos módulos "cerrados". Están **operativos**, que no es lo mismo: esta sección conserva el inventario original y señala los cierres verificados en esta revisión.

### Módulos 15-22 — inventario de la Tanda 0 con cierres verificados

| Módulo | 🔴 Alta | 🟡 Media | 🟢 Baja |
|---|:---:|:---:|:---:|
| 15 Postulaciones | [~~15-P-01~~](15-MODULO-POSTULACIONES.md) | [~~15-P-02~~](15-MODULO-POSTULACIONES.md) [~~15-P-03~~](15-MODULO-POSTULACIONES.md) [~~15-P-06~~](15-MODULO-POSTULACIONES.md) | `15-P-04` |
| 16 Auditoría | [~~16-P-01~~](16-MODULO-AUDITORIA.md) | [~~16-P-02~~](16-MODULO-AUDITORIA.md) [~~16-P-03~~](16-MODULO-AUDITORIA.md) `16-P-04` `16-P-06` | `16-P-05` |
| 17 Aprobaciones | — | `17-P-03` | `17-P-06` |
| 18 Alertas | [~~18-P-02~~](18-MODULO-ALERTAS.md) [~~18-P-04~~](18-MODULO-ALERTAS.md) | [~~18-P-01~~](18-MODULO-ALERTAS.md) `18-P-03` `18-P-06` `18-P-07` | `18-P-05` |
| 19 Documentos | [~~19-P-01~~](19-MODULO-DOCUMENTOS.md) | `19-P-02` `19-P-03` [~~19-P-04~~](19-MODULO-DOCUMENTOS.md) | [~~19-P-05~~](19-MODULO-DOCUMENTOS.md#verificación-de-19-p-05) `19-P-06` |
| 20 Configuración | [~~20-P-01~~](20-MODULO-CONFIGURACION.md) [~~20-P-02~~](20-MODULO-CONFIGURACION.md) [~~20-P-05~~](20-MODULO-CONFIGURACION.md) [~~20-P-11~~](20-MODULO-CONFIGURACION.md) | `20-P-03` ~~`20-P-04`~~ `20-P-10` | — |
| 21 Skills / certs | — | ~~`21-P-03`~~ [~~21-P-04~~](21-MODULO-SKILLS-CERTIFICACIONES.md) [~~21-P-05~~](21-MODULO-SKILLS-CERTIFICACIONES.md) | `21-P-06` ~~`21-P-07`~~ |
| 22 Tareas portal | [~~22-P-01~~](22-MODULO-TAREAS-PORTAL.md) | [~~22-P-02~~](22-MODULO-TAREAS-PORTAL.md) ~~`22-P-04`~~ | ~~`22-P-03`~~ `22-P-05` |

---

## 5. Deuda que no está en ninguna tabla de módulo

Cosas que no pertenecen a un módulo pero condicionan a todos.

| # | Deuda | Evidencia | Consecuencia |
|---|---|---|---|
| ~~G-01~~ | ~~Alembic no es la fuente de verdad del esquema~~ | Antes, `app/main.py:19` llamaba `Base.metadata.create_all()` y el primer parche incremental tenía `down_revision = None` sin crear tablas. | `create_all` no alteraba el esquema existente; `20260806_01` no encontraba las restricciones antiguas que debía eliminar en una base creada así. ✅ **Resuelto 2026-08-07** (issue #2): se retiró `create_all()` de `app/main.py` y se encadenó `20260807_00` antes de `20260522_01`. |
| ~~G-02~~ | ~~Sin migración base~~ | Antes, `alembic upgrade head` sobre una base vacía intentaba `add_column` sobre tablas inexistentes. | ✅ **Resuelto 2026-08-07** (issue #2): `20260807_00_esquema_base_completo.py` crea el esquema base; `app/db/migrate.py` ejecuta `alembic upgrade head` al arrancar el contenedor. |
| G-03 | Secretos comprometidos sin rotar | `docs/deploy/HANDOFF-CLAUDE-OPS-UBUNTU.md` | `POSTGRES_PASSWORD`, `JWT_SECRET_KEY` y el token DuckDNS deben rotarse **antes** de cualquier exposición pública |
| ~~G-04~~ | ~~Logs de desarrollo en el repo~~ | — | ✅ **Resuelto 2026-08-06**: `*.log` en el `.gitignore` raíz. Los 10 archivos `backend-*.log` siguen en disco pero fuera del repositorio |
| ~~G-05~~ | ~~`FIX-INVENTARIO-PRIMERO-SIN-INTEGRACION.ml`~~ | `FIX/` | ✅ **Resuelto 2026-08-08**: era un stub de 7 líneas con extensión mal escrita, contenido ya completo en el `.md` gemelo — se borró el `.ml`, no se renombró (habría chocado con el `.md` existente) |
| G-06 | Módulos backend sin ficha | `organizations/`, `collection/` | Registrados en `api/router.py` y sin documento propio. Son thin (1 endpoint cada uno) — se cubren en 01 y 04 |

**G-01 y G-02 ya no bloquean la FASE 2.8** (deploy self-hosted). Ver [Tanda 0-bis en el roadmap](../ROADMAP.md).

---

## 6. Decisiones que desbloquean varios pendientes a la vez

| Decisión | Desbloquea | Recomendación |
|---|---|---|
| Storage de archivos | ~~10-P-05~~ · ~~15-P-02~~ · ~~19-P-01~~ · [~~21-P-05~~](21-MODULO-SKILLS-CERTIFICACIONES.md) | ✅ Storage local persistente; adjunto de certificación implementado en `fbb8ef2` |
| Librería de diagramación | [~~23-P1~~](23-MODULO-TOPOLOGIA.md) · `27-P3` | **React Flow** (`@xyflow/react`) ya se usa en la visualización de topología y podría reutilizarse en `27-P3` |
| Editor ArchiMate propio vs. importar de Archi | `27-P3` | **Importar** — ahorra ~3 sesiones |
| ¿Se retoma FASE 2.6 del lab? | `30-P7` | El lab es el mejor entorno de pruebas del módulo 30 |
| Estrategia Alembic | ~~G-01~~ · ~~G-02~~ | ✅ Migración base generada con `--autogenerate` y `create_all` retirado de `main.py`; ver sección 5 |

---

## Cómo mantener este archivo

Se actualiza **al cerrar un pendiente o al detectar uno nuevo**, no en cada commit.

1. Tachar el pendiente en el archivo de su módulo con la evidencia (`archivo:línea`)
2. Ajustar los contadores de la sección 1 solo cuando haya un recuento verificable
3. Tachar el ID en las tablas del índice y conservar la evidencia del cierre

Si un pendiente aparece en dos módulos, se marca el duplicado y **se arregla una sola vez** — como `17-P-04` / `21-P-01`.

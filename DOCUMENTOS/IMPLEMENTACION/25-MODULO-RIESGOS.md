# Implementación — Módulo Gestión de Riesgos

> [Plan y alcance](../PLANIFICACION/25-MODULO-RIESGOS.md) · Creado el 2026-08-05 · Revisado el 2026-12-14 en `5ec0a0f` (33-P-12).

**P1 completa.** El [registro de riesgos](../../PY-MK/backend/app/modules/risks/service.py) y el [mapa de calor](../../PY-MK/frontend/src/app/%28admin%29/dashboard/risks/page.tsx) están integrados. El umbral configurable por cliente permite comparar los puntajes residuales. P2 conserva su alcance cerrado. La segunda vista del riesgo residual figura como mejora en la fila 17.

---

## ✅ P1 — Registro de riesgos

| # | Requisito | Estado | Notas |
|---|-----------|--------|-------|
| 1 | Modelo `RiskAsset` con valoración CIA | ✅ | `app/db/models/risk.py`; FK opcional `device_id` sin duplicar inventario |
| 2 | Modelo `Risk` con cadena causal completa | ✅ | `app/db/models/risk.py`; amenaza/vulnerabilidad descriptivas en P1 (catálogos quedan en P2) |
| 3 | Migración Alembic | ✅ | `20260809_05_risks.py`; `tests/test_risks_migration.py` verifica FK opcional y constraints. En la verificación original, `alembic heads` devolvió `20260809_05 (head)` |
| 4 | Cálculo automático de `inherent_score` | ✅ | Servicio deriva `likelihood × impact`; `tests/test_risks.py` prueba create/update con payload arbitrario y verifica el valor persistido |
| 5 | Cálculo de `business_value` = máx(C,I,A) | ✅ | Recalculado al crear y editar |
| 6 | `GET/POST/PUT /risks` con guard por organización | ✅ | Incluye detalle y DELETE; acceso ajeno responde 404 |
| 7 | Validación: residual ≤ inherente | ✅ | Servicio + constraint DB; `tests/test_risks.py` prueba create y update con respuesta 422 |
| 8 | Umbral de aceptación configurable por cliente | ✅ | Entero de 1 a 25, opcional para clientes existentes. El panel distingue los valores que superan el límite, los que quedan dentro y los datos pendientes. |
| 9 | Página `/dashboard/risks` con tabla filtrable | ✅ | Filtro por cliente; agregado junto con P2 (ver evidencia abajo) — el mapa de calor cumple el rol de "tabla filtrable" visual |
| 10 | Formulario de alta con selección de activo | ✅ | Formulario de alta de activo y de riesgo (con selección de activo por cliente) en la misma página |

### Evidencia del umbral por cliente

- La consulta y la edición usan `/risks/clients/{id}/threshold`. El servidor comprueba el alcance del cliente y los permisos de Riesgos. La edición se limita al administrador y al superadministrador.
- La migración `20261222_08` deja sin definir el umbral de los clientes existentes y aplica el rango de 1 a 25. Guardar un cambio registra el valor anterior y el nuevo, sin alterar puntajes, el mapa de calor ni estados de los riesgos.
- En «Todos los clientes» no se aplica un umbral común. Al escoger un cliente, el valor y las comparaciones corresponden solo a esa selección.
- ✅ Backend con datos ficticios. Las pruebas nuevas de API arrojaron `20 passed, 2 warnings in 15.80s`. La regresión de Riesgos, Catálogos, menú y accesos arrojó `56 passed, 7 warnings in 42.37s`. La prueba de migración en SQLite temporal arrojó `2 passed, 2 warnings in 2.71s`.
- ✅ Frontend. Pasaron las 7 pruebas de Node, TypeScript y ESLint. Chromium comprobó el cambio de cliente durante el guardado, la conservación del valor confirmado tras un error y la revocación de acceso. Las pruebas visuales se hicieron con respuestas simuladas, sin solicitudes de red, a 375 y 1260 px.
- ⏭️ No se ejecutó PostgreSQL local. El daemon local no estaba disponible. La migración se valida también contra el PostgreSQL efímero del CI.

## ✅ P2 — Catálogos y mapa de calor

| # | Requisito | Estado | Notas |
|---|-----------|--------|-------|
| 11 | Modelos `Threat` y `Vulnerability` | ✅ | `app/db/models/risk.py`; N:N con `Risk` vía `risk_threats`/`risk_vulnerabilities` (no se copia texto, se referencia la fila del catálogo) |
| 12 | Seed de amenazas ISO 27005 / MAGERIT | ✅ | `seed_risk_catalog()` en `app/db/seed.py`: 10 amenazas globales (deliberada/accidental/ambiental) |
| 13 | Seed de vulnerabilidades comunes | ✅ | 10 vulnerabilidades globales (técnica/organizacional/física) en el mismo seed |
| 14 | Distinción catálogo global vs. propio (`is_global`) | ✅ | `organization_id` nulo = global (visible por todos); `UniqueConstraint(organization_id, code)` permite que una organización defina su propio código sin chocar con el catálogo global |
| 15 | **Mapa de calor 5×5** con riesgos posicionados | ✅ | `GET /risks/heatmap` agrupa por `(likelihood, impact)`; página `/dashboard/risks` lo renderiza como grilla 5×5 |
| 16 | Clic en celda → listado de riesgos | ✅ | Cada celda del mapa muestra las tarjetas de los riesgos que caen ahí, con selects para reubicar (`likelihood`/`impact`) sin recargar la página |
| 17 | Vista inherente vs. residual lado a lado | 🟡 | El mapa muestra el score inherente (celda = `likelihood × impact`); el residual ya se calcula y persiste (P1) pero no tiene una segunda grilla dedicada — queda como mejora futura |
| 18 | Colores por nivel según la escala definida | ✅ | 4 bandas de color (`≥20` rojo, `≥12` naranja, `≥6` amarillo, resto verde) |

### Evidencia verificada (2026-08-09)

- Migración `20260809_08_risk_catalogs.py` (encadenada tras `20260809_07`), verificada con `alembic upgrade head` sobre Postgres 16 limpio.
- Suite completa: **166 tests pasan, 1 skip** (incluye `test_risk_catalogs.py` — 7 casos: reutilización de catálogo sin duplicar texto, aislamiento de catálogo propio entre organizaciones, rechazo de código duplicado en la misma org, actualización de asociaciones, referencia inexistente → 404, las 25 celdas del mapa ocupadas, reubicación de un riesgo entre celdas — y `test_risk_catalogs_migration.py`).
- Smoke test manual end-to-end vía `curl`: login → crear cliente → crear activo → crear riesgo con `threat_ids`/`vulnerability_ids` del catálogo global sembrado → `GET /risks/heatmap?client_id=` refleja la celda ocupada → `PUT /risks/{id}/associations` reemplaza amenazas/vulnerabilidades reutilizando filas existentes → crear entrada de catálogo duplicada (`code` ya usado en la misma org) → `409` → referenciar `threat_ids` inexistente → `404`.
- Página `/dashboard/risks` (nueva): formulario de alta de activos y de riesgos con selección de amenazas/vulnerabilidades del catálogo, mapa de calor interactivo y gestión del catálogo (alta rápida de amenaza/vulnerabilidad). Enlazada en el sidebar. `npx tsc --noEmit` sin errores.

## ⏳ P3 — Tratamiento y vínculo con controles

| # | Requisito | Estado |
|---|-----------|--------|
| 19 | Modelo `RiskControl` (N:N con controles del SGSI) | ⏳ |
| 20 | Cálculo de riesgo residual tras controles | ⏳ |
| 21 | Plan de tratamiento con responsable y fecha | ⏳ |
| 22 | **Aceptar riesgo: rol admin+, justificación obligatoria, audit log** | ⏳ 🔴 |
| 23 | Marca de inconsistencia: `treated` sin controles | ⏳ |
| 24 | Alerta de `review_date` vencida | ⏳ |

## ⏳ P4 — Generación automática

| # | Requisito | Estado |
|---|-----------|--------|
| 25 | Hallazgo `critical` → riesgo candidato precargado | ⏳ |
| 26 | `Device.criticality = critical` → activo sugerido | ⏳ |
| 27 | `data_classification = restricted` → confidencialidad 5 | ⏳ |
| 28 | Licencia vencida → vulnerabilidad "sin soporte" | ⏳ |
| 29 | Puerto de gestión sin ACL → vulnerabilidad de exposición | ⏳ |

## ⏳ P5 — Informes

| # | Requisito | Estado |
|---|-----------|--------|
| 30 | Export XLSX del registro de riesgos | ⏳ |
| 31 | PDF ejecutivo: top 10, distribución, evolución | ⏳ |
| 32 | Vista para rol `client` (solo sus riesgos) | ⏳ |

---

## Dependencias

| Depende de | Estado | Para qué |
|---|---|---|
| 05 Dispositivos | ✅ | Activos técnicos y su criticidad |
| 06 Revisiones | ✅ | Generación automática desde hallazgos (P4) |
| 24 Cumplimiento | ✅ | [Catálogo de controles disponible](24-MODULO-CUMPLIMIENTO-SGSI.md). El vínculo con riesgos corresponde a 25-P3. |
| 18 Alertas | ✅ | Alerta de revisión vencida (P3) |

---

## 🎓 Alineación académica

- **Curso Seguridad de la Información** — la evaluación de riesgos es el núcleo del SGSI (entregable U2)
- **Curso Auditoría de Sistemas** — la auditoría verifica que el tratamiento se ejecutó
- **Entregable E5** (CE032) del perfil de egreso

El mapa de calor es, además, el artefacto que mejor funciona en una sustentación: se entiende en tres segundos sin explicación técnica.

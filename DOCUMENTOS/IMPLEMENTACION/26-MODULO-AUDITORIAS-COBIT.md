# Implementación — Módulo Auditorías de Sistemas

> [Plan y alcance](../PLANIFICACION/26-MODULO-AUDITORIAS-COBIT.md) · Creado el 2026-08-05 · Revisado el 2026-12-14 en `5ec0a0f` (33-P-12).

**P1 parcial.** La [API de auditorías](../../PY-MK/backend/app/modules/audits/routers/router.py) gestiona encargos y exporta el plan a PDF. Faltan la lista y el formulario del panel.

---

## 🟡 P1 — Encargo y plan de auditoría

| # | Requisito | Estado | Notas |
|---|-----------|--------|-------|
| 1 | Modelo `Audit` con tipo, marco, cronograma y opinión | ✅ | `db/models/audit.py` — no confundir con `AuditLog` (log técnico) |
| 2 | Migración Alembic | ✅ | `20260809_05_audits.py` |
| 3 | Correlativo automático `AUD-2026-NNN` | ✅ | Por organización y año — cuenta auditorías del año actual de esa org y suma 1, sin colisión entre organizaciones |
| 4 | `GET/POST/PUT /audits` con guard por organización | ✅ | `modules/audits/routers/router.py` |
| 5 | **Validación de independencia del auditor** | ✅ | Derivada de `ProjectMember`: si el auditor propuesto es miembro de algún proyecto del cliente auditado, se rechaza con 422. No existe un campo "responsable operativo" dedicado en `Client`, así que se usa la señal ya existente en el modelo de datos |
| 6 | Página `/dashboard/audits` con listado y filtros | ⏳ | La lista está disponible por API |
| 7 | Formulario de alta: objetivo, alcance, criterios, equipo | ⏳ | Requiere la UI (#6) |
| 8 | **Export del Plan de Auditoría a PDF** | ✅ | `GET /audits/{id}/plan-pdf` — objetivo, alcance, criterios, equipo, cronograma y recursos, motor ReportLab propio (no acoplado a `reports/services/pdf_service.py`) |

Validado con `tests/test_audits.py`: correlativo incremental, auditor responsable operativo bloqueado (422), auditor sin conflicto permitido, PDF válido (`%PDF` + secciones), aislamiento cross-tenant, colaborador consulta pero no crea.

## ⏳ P2 — Programa de trabajo

| # | Requisito | Estado |
|---|-----------|--------|
| 9 | Modelo `AuditProgram` con procedimiento y resultado | ⏳ |
| 10 | Seed del catálogo de objetivos COBIT 2019 | ⏳ |
| 11 | Asignación de pruebas a auditores | ⏳ |
| 12 | Registro de resultado (`effective` a `ineffective`) | ⏳ |
| 13 | Nivel de madurez 0-5 por objetivo | ⏳ |
| 14 | Vista de avance en porcentaje | ⏳ |

## ⏳ P3 — Hallazgos

| # | Requisito | Estado |
|---|-----------|--------|
| 15 | Modelo `AuditFinding` con los **5 atributos ISO 19011** | ⏳ 🔴 |
| 16 | Formulario que **obliga** condición/criterio/causa/efecto/recomendación | ⏳ 🔴 |
| 17 | Respuesta de la dirección auditada | ⏳ |
| 18 | Plan de acción con responsable y fecha | ⏳ |
| 19 | Vínculo `accepted_risk` → riesgo aceptado del módulo 25 | ⏳ |
| 20 | Cierre de hallazgo con evidencia | ⏳ |

## ⏳ P4 — Informe final

| # | Requisito | Estado |
|---|-----------|--------|
| 21 | Modelo `AuditEvidence` (manual + derivada) | ⏳ |
| 22 | **Export del Informe Final a PDF** con estructura normativa | ⏳ |
| 23 | Secciones: resumen ejecutivo, alcance, metodología, hallazgos, opinión, plan, anexos | ⏳ |
| 24 | Validación: no se emite si hay pruebas sin resultado | ⏳ 🔴 |
| 25 | Opinión emitida solo por el `lead_auditor` | ⏳ 🔴 |
| 26 | Cliente ve la auditoría solo con `status = closed` | ⏳ 🔴 |

## ⏳ P5 — Evidencia derivada

| # | Requisito | Estado | Origen |
|---|-----------|--------|--------|
| 27 | Extracto del audit log por periodo | ⏳ | Módulo 16 |
| 28 | Hallazgos de revisiones técnicas como evidencia | ⏳ | Módulo 06 |
| 29 | Estado de controles del SGSI | ⏳ | Módulo 24 |
| 30 | Inventario de activos con propietario | ⏳ | Módulo 05 |
| 31 | Papeles de trabajo inmutables tras el cierre | ⏳ 🔴 | — |

## ⏳ P6 — Seguimiento

| # | Requisito | Estado |
|---|-----------|--------|
| 32 | Auditoría tipo `follow_up` enlazada a una previa | ⏳ |
| 33 | Verificación de cierre de hallazgos anteriores | ⏳ |
| 34 | Comparativa de madurez entre auditorías | ⏳ |

---

## Dependencias

| Depende de | Estado | Impacto |
|---|---|---|
| 16 Auditoría (audit log) | ✅ | Evidencia derivada (P5) |
| 06 Revisiones | ✅ | Evidencia técnica (P5) |
| 13 Usuarios | ✅ | Auditores y validación de independencia |
| 24 Cumplimiento | ✅ | [Estado de controles disponible](24-MODULO-CUMPLIMIENTO-SGSI.md) como fuente para P5. |
| 25 Riesgos | ⏳ | El vínculo de P3 requiere la aceptación de riesgos de [25-P3](25-MODULO-RIESGOS.md). |

---

## 🎓 Alineación académica

| Fase | Entregable del curso | Peso |
|---|---|---|
| **P1** | Plan de Auditoría | **25%** |
| **P4** | Informe Final de Auditoría + sustentación | **30%** |

**55% de la nota** del curso Auditoría de Sistemas sale de dos exports de este módulo. Construirlo **produce** el entregable en lugar de duplicar trabajo.

Aplicado sobre la infraestructura de Franco's SAC, además genera evidencia para la rúbrica E5 "Registro y Auditoría" del perfil de egreso.

---

## ⚠️ Nota sobre el nombre

Coexisten dos módulos con nombre parecido y hay que mantenerlos separados en la UI:

| Módulo | Nombre en el sidebar | Qué es |
|---|---|---|
| 16 | **Registro de actividad** | Audit log técnico, inmutable |
| 26 | **Auditorías** | Encargos formales de auditoría |

Usar etiquetas distintas evita confundir al usuario y al equipo.

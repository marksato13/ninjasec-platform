# Implementación — Módulo Habilidades y Certificaciones

> Basado en: `PLANIFICACION/21-MODULO-SKILLS-CERTIFICACIONES.md`
> Documentado retroactivamente: 2026-08-05 (módulo ya construido)

---

## Checklist de implementación

### Entidades

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Modelo `Skill` (catálogo global con categoría) | ✅ | `db/models/skill.py` |
| 2 | Modelo `UserSkill` con nivel y estado | ✅ | `db/models/user_skill.py` |
| 3 | Modelo `UserCertification` con emisor y credencial | ✅ | `db/models/user_certification.py` |
| 4 | `issued_at` / `expires_at` para vigencia | ✅ | `user_certification.py` |
| 5 | Enums `SkillStatus` y `CertificationStatus` | ✅ | `db/models/enums.py` |
| 6 | `verified_by` + `verified_at` en ambas tablas | ✅ | ambos modelos |

### Endpoints — Skills

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 7 | `GET /skills/` catálogo abierto | ✅ | `modules/skills/routers/router.py:30` |
| 8 | `POST /skills/` alta en catálogo | ✅ | `router.py:38` |
| 9 | `GET /skills/user-skills` | ✅ | `router.py:62` |
| 10 | `POST /skills/user-skills` (autodeclaración) | ✅ | `router.py:94` |
| 11 | `PUT /skills/user-skills/{id}` | ✅ | `router.py:168` |
| 12 | `POST /skills/user-skills/{id}/verify` solo super_admin | ✅ | `router.py:220` |

### Endpoints — Certificaciones

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 13 | `GET /user-certifications/` | ✅ | `modules/certifications/routers/router.py:26` |
| 14 | `POST /user-certifications/` | ✅ | `router.py:38` |
| 15 | `PUT /user-certifications/{id}` | ✅ | `router.py:84` |
| 16 | `POST /user-certifications/{id}/verify` solo super_admin | ✅ | `router.py:125` |

### Integración con otros módulos

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 17 | Certificaciones visibles en el directorio de colaboradores | ✅ | `(admin)/dashboard/collaborators/page.tsx` |
| 18 | Verificación centralizada en la bandeja de aprobaciones | ✅ | `(admin)/dashboard/approvals/page.tsx` |
| 19 | Registro en audit log de cada verificación | ✅ | vía `AuditService` |

---

## Pendientes detectados

| # | Pendiente | Prioridad | Detalle |
|---|-----------|-----------|---------|
| ~~21-P-01~~ | ~~**Re-verificación al editar**~~ | — | ✅ **Resuelto 2026-08-06**: `app/common/verification.py` → `revoke_verification_if_changed()`. Editar `level` de una skill aprobada la devuelve a `pending` y limpia `verified_by`/`verified_at`. Reenviar el mismo valor no revoca. Tests en `tests/test_reverification_on_edit.py` (6) |
| ~~21-P-02~~ | ~~**Expiración automática**~~ | — | ✅ **Resuelto 2026-08-06**: campos derivados `is_expired`, `days_until_expiry` y `effective_status` en `UserCertificationRead`. No muta el `status` almacenado: se recalcula en cada lectura. UI en gris con "vencida" + aviso a 30 días. Tests en `tests/test_certifications_expiry.py` (5) |
| ~~21-P-03~~ | ~~Filtro de colaboradores por skill~~ | — | ✅ Implementado en el directorio. Las opciones salen de las skills aprobadas y se ordenan alfabéticamente. El filtro exige todas las skills elegidas, muestra chips que se pueden quitar y se reinicia con los demás filtros. El nombre del perfil se usa en tarjetas y filas si falta en el directorio de usuarios. |
| ~~21-P-04~~ | ~~Certificaciones del equipo en el portal cliente~~ | ✅ **Implementado** | La ficha de proyecto muestra las certificaciones vigentes y validadas de sus miembros (`PY-MK/frontend/src/app/(portal)/portal/projects/[projectId]/page.tsx:35`; `PY-MK/frontend/src/components/formacion/equipo-certificado.tsx:16-49`; `PY-MK/backend/app/modules/certifications/routers/router.py:401`). Pruebas de visibilidad y alcance en `PY-MK/backend/tests/test_certificados_adjuntos.py:236-275`; commit `fbb8ef2`. |
| ~~21-P-05~~ | ~~Adjuntar el certificado (PDF)~~ | ✅ **Implementado** | «Adjuntar certificado» admite PDF y lo guarda como archivo de la certificación (`PY-MK/frontend/src/components/formacion/mis-certificaciones.tsx:28-60`; `PY-MK/backend/app/modules/certifications/routers/router.py:317-397`). Prueba de subida y descarga en `PY-MK/backend/tests/test_certificados_adjuntos.py:99-127`; commit `fbb8ef2`. |
| 21-P-06 | Niveles normalizados | 🟢 Baja | `level` es texto libre → "avanzado", "Avanzado", "senior" conviven sin criterio |
| ~~21-P-07~~ | ~~Matriz de capacidades del equipo~~ | — | ✅ **Resuelto 2026-12-02**. En Formación → Equipo, la vista Por skill usa la matriz ya cargada para mostrar una columna por persona, contar las validaciones y ordenar los puntos únicos primero. [Evidencia](#matriz-por-skill) |
| 21-P-08 | **Niveles del colaborador** | 🟡 Media | 5 niveles en Formación. Suma solo lo validado por otra persona; el ascenso lo decide un admin. Backend `modules/growth`, reglas en `app/core/niveles.py`, migración `20261207_01`. Tests en `tests/test_niveles_del_colaborador.py` |

---

### Evidencia de 21-P-03

- Frontend: `PY-MK/frontend/src/app/(admin)/dashboard/collaborators/page.tsx` y `PY-MK/frontend/src/lib/api/collaborators.ts`.
- ✅ Pasó `node node_modules/typescript/bin/tsc --noEmit -p .` desde `PY-MK/frontend`. Código 0, sin salida.
- ✅ Pasó `node node_modules/eslint/bin/eslint.js "src/app/(admin)/dashboard/collaborators" src/lib/api --max-warnings=0` desde `PY-MK/frontend`. Código 0, sin salida.
- ✅ Pasó la prueba del componente con Playwright y perfiles sintéticos. Salida: `390 px | scrollWidth=390 | controles ≥44×44 px | etiquetas visibles | opciones ordenadas, intersección, retirada, foco, limpieza y nombres en tarjeta y tabla verificados.`
- ❌ Falló `python -B -m pytest -q -p no:cacheprovider tests/test_colaboradores_skills.py` con `PYTHONPATH=.` desde `PY-MK/backend`. La prueba del contrato de `GET /collaborators/` cubre nombre, skills aprobadas y aislamiento por organización. La importación de `app/modules/projects/routers/repositories.py` detuvo la ejecución antes de la colección con `AssertionError: Status code 204 must not have a response body`.

## Matriz por skill

- ✅ Pasó `node node_modules/typescript/bin/tsc --noEmit -p .` en `PY-MK/frontend`. Código 0, sin salida.
- ✅ Pasó `node node_modules/eslint/bin/eslint.js src/components/formacion --max-warnings=0` en `PY-MK/frontend`. Código 0, sin salida.
- ✅ Pasó la comprobación del componente con datos sintéticos. Salida `Selector, marcas, conteos sin duplicados, orden y estado vacío verificados.`
- ✅ Pasó la comprobación de la tabla renderizada con siete colaboradores sintéticos en Playwright. Salida `390 px: scroll interno, columna fija y página sin desborde.`

---

## Fichas de tecnologías en Formación

| # | Requisito | Estado | Evidencia |
|---|-----------|--------|-----------|
| ~~21-P-09~~ | Filtro por línea en la URL y ficha por tecnología | ✅ Implementado | `PY-MK/frontend/src/components/formacion/tecnologias.tsx`, `tecnologia-panel.tsx` y `src/lib/tecnologias-info.ts` |

- ✅ Pasó `npx tsc --noEmit -p .` en `PY-MK/frontend`. Código 0, sin salida.
- ✅ Pasó `npx eslint src/components/formacion/tecnologias.tsx src/components/formacion/tecnologia-panel.tsx src/components/formacion/rutas-estudio.tsx src/components/ui/modal.tsx src/lib/tecnologias-info.ts --max-warnings=0`. Código 0, sin salida.
- ✅ Pasó la comprobación de carga con datos sintéticos. Salida: `Fichas: JSON vacío, filtros de URL y campos opcionales verificados.`
- ⏭️ No se ejecutó el recorrido en navegador. La verificación local cubrió tipado, lint y carga de datos.

---

## Avance de rutas de formación

| # | Requisito | Estado | Evidencia |
|---|-----------|--------|-----------|
| ~~21-P-10~~ | Consultar y editar el avance propio, revisar el avance del equipo y validar módulos | ✅ Implementado | `study-progress.tsx` se integra en Formación → Rutas y en Mi perfil del portal. La vista de equipo se monta solo para administradores. |

- ✅ `node node_modules/typescript/bin/tsc --noEmit -p .`. Código 0, sin salida.
- ✅ `node node_modules/eslint/bin/eslint.js src/components/formacion src/lib/api/study.ts src/lib/query-keys.ts --max-warnings=0`. Código 0, sin salida.
- ✅ Comprobación del esquema con datos sintéticos. Salida: `Límites de horas, evidencia, notas y estados verificados.`
- ❌ La carga local en Playwright devolvió `500 Internal Server Error`. Next.js informó `ENOENT` para `.next/dev/required-server-files.json` después de que el arranque normal fallara con `spawn EPERM`.
- ⏭️ El recorrido con datos sintéticos a 390 px quedó sin ejecutar. La herramienta de Playwright para preparar los datos exigió una aprobación indisponible.
- Al cambiar las horas o la evidencia de un módulo validado, el servidor lo devuelve a `completed`, limpia `validated_by` y `validated_at`, y registra `revalidation_required` en auditoría. Las notas conservan la validación. La interfaz pide confirmación antes de guardar y recarga el estado devuelto por la API.
- La cobertura de revalidación está en `tests/test_formacion.py::test_cambiar_la_evidencia_de_lo_validado_pide_validarlo_otra_vez` y las pruebas siguientes, que cubren horas, notas y guardado sin enviar `status`.
- ✅ Revisión del PR #283. `node node_modules/typescript/bin/tsc --noEmit -p .` y `node node_modules/eslint/bin/eslint.js src/components/formacion src/components/perfil src/components/ui/modal.tsx src/lib/api/study.ts --max-warnings=0`. Ambos terminaron con código 0 y sin salida.
- ✅ Comprobación de la caché con TanStack Query y datos sintéticos. Salida: `403 con datos previos, expulsión de equipo y detalle, y reintento autorizado verificados.`

---

## ✅ Riesgo cerrado — 2026-08-06

**`21-P-02` tenía consecuencia externa.** Si el directorio mostraba "CCNA — verificado" con una certificación caducada en 2024, se presentaba información falsa a un cliente.

**Cerrado** con campos derivados en `UserCertificationRead`:

| Campo | Qué resuelve |
|---|---|
| `is_expired` | `expires_at < ahora`. Sin fecha = no caduca |
| `days_until_expiry` | Negativo si ya venció. Habilita el aviso previo de `18-P-03` |
| `effective_status` | Lo que debe pintar la UI. `approved` + vencida → `expired` |

**Por qué derivado y no un job que mute `status`:** no requiere migración ni tarea programada, no puede desincronizarse porque se recalcula en cada respuesta, y preserva el hecho histórico de que sí fue aprobada.

**Un caso que no era obvio:** una certificación `rejected` y vencida sigue siendo `rejected`. La expiración no puede pisar un estado que ya era negativo — está cubierto por test.

**En la UI:** el directorio de colaboradores cuenta solo las vigentes, ordena las válidas primero y pinta las vencidas en gris tachado. El perfil del propio colaborador avisa a 30 días del vencimiento.

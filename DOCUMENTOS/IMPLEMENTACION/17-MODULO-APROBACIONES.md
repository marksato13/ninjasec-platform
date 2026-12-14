# Implementación — Módulo Aprobaciones

> Basado en: `PLANIFICACION/17-MODULO-APROBACIONES.md`
> Documentado retroactivamente: 2026-08-05 (módulo ya construido)

---

## Checklist de implementación

### Vista consolidada original

Los puntos 1 a 4 documentan la bandeja anterior. `frontend/next.config.ts` redirige `/dashboard/approvals` a `/dashboard/formacion?tab=validar`. Para el contador vigente, ver los puntos 15 a 17.

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Carga en paralelo de skills, certs, doc-types, docs y proyectos | ✅ | `(admin)/dashboard/approvals/page.tsx` → `Promise.all` de 5 queries |
| 2 | Query key única `["approvals"]` | ✅ | `approvals/page.tsx` |
| 3 | Filtro de documentos por proyecto | ✅ | `approvals/page.tsx` → `docProjectFilter` |
| 4 | Modal de alta de tipo de documento | ✅ | `approvals/page.tsx` + `components/ui/modal.tsx` |

### Endpoints de verificación

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 5 | `POST /skills/user-skills/{id}/verify` — solo super_admin | ✅ | `modules/skills/routers/router.py:220` |
| 6 | `POST /user-certifications/{id}/verify` exige `training.verify_certifications` y escritura en Formación | ✅ | `modules/certifications/routers/router.py` → `verify_user_certification` |
| 7 | `POST /project-docs/{id}/verify` — solo super_admin | ✅ | `modules/docs/routers/router.py:276` |
| 8 | `POST /project-docs/{id}/toggle` (activar/desactivar) | ✅ | `modules/docs/routers/router.py:324` |
| 9 | `POST /doc-types` + `PUT /doc-types/{id}` — solo super_admin | ✅ | `modules/docs/routers/router.py:65` / `:90` |

### Sello de verificación

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 10 | `verified_by` + `verified_at` en `user_skills` | ✅ | `db/models/user_skill.py` |
| 11 | `verified_by` + `verified_at` en `user_certifications` | ✅ | `db/models/user_certification.py` |
| 12 | `verified_by` + `verified_at` en `project_docs` | ✅ | `db/models/project_doc.py` |
| 13 | Registro en audit log tras cada verificación | ✅ | vía `AuditService` |

### Notificaciones

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 14 | `notifySuccess` / `notifyError` (nunca `alert()`) | ✅ | `lib/alerts.ts` |

### `17-P-01` / `17-P-02` — contador y rechazo trazable

| # | Criterio | Estado | Evidencia verificable |
|---|----------|--------|-----------------------|
| 15 | El menú **Formación** y la pestaña **Validar** comparten el total positivo para `super_admin` | ✅ | `frontend/src/components/dashboard/sidebar.tsx` y `frontend/src/app/(admin)/dashboard/formacion/page.tsx` usan `usePendingApprovals` de `frontend/src/lib/hooks/use-pending-approvals.ts`. La consulta exige un menú vigente del mismo perfil y Formación visible y habilitada. |
| 16 | El contador suma skills y certificaciones en `pending` del tenant actual | ✅ | `backend/app/modules/skills/routers/router.py` expone `GET /skills/approvals/pending-count`; el query filtra por `User.organization_id == current_user.organization_id` y por estados `SkillStatus.PENDING` / `CertificationStatus.PENDING` |
| 17 | Validar o rechazar una habilidad o certificación actualiza el total | ✅ | `frontend/src/components/formacion/validar.tsx` invalida el prefijo `QK.pendingApprovals()`. Ambas vistas consultan con `[...QK.pendingApprovals(), user.id]` para separar las lecturas de cada superadministrador. |
| 18 | Rechazar exige motivo no vacío desde la UI | ✅ | `approvals/page.tsx` abre el modal **Motivo del rechazo**, usa el placeholder **"Explica qué debe corregir el solicitante"** y muestra `notifyError("El motivo de rechazo es obligatorio")` si el texto queda vacío tras `trim()` |
| 19 | Rechazar exige motivo no vacío desde el backend | ✅ | `UserSkillVerify` y `UserCertificationVerify` normalizan `rejection_reason` con `strip()` y devuelven validación 422 con **"El motivo de rechazo es obligatorio"** cuando `status == "rejected"` sin motivo |
| 20 | El motivo se persiste y queda visible para el solicitante | ✅ | Migración `20260808_04_approval_rejection_reason.py` agrega `rejection_reason` a `user_skills` y `user_certifications`; `portal/profile/page.tsx` muestra **"Motivo:"** en skills/certificaciones rechazadas |
| 21 | Aprobar no exige motivo ni hereda un motivo anterior | ✅ | `verify_user_skill()` y `verify_user_certification()` guardan `rejection_reason` solo cuando el estado final es `rejected`; en otro estado lo limpian con `None` |
| 22 | La auditoría conserva el motivo de rechazo | ✅ | Los eventos `user_skill.rejected` y `user_certification.rejected` incluyen `rejection_reason` en `metadata_json` |

**Flujo original de la bandeja de Aprobaciones (2026-08-08)**

- El flujo de aprobación existente se conserva explícitamente: el `super_admin` puede aprobar skills y certificaciones desde la misma bandeja, usando los botones **Aprobar** sin modal de motivo. La acción sigue grabando `status = approved`, `verified_by`, `verified_at` y audit log.
- El botón **Rechazar** ya no cambia el estado de inmediato. Primero abre el modal **Motivo del rechazo**.
- Si el aprobador confirma el rechazo sin texto útil, la UI muestra **"El motivo de rechazo es obligatorio"** y no llama al endpoint.
- Si alguien llama al endpoint directamente con `{"status": "rejected"}` o con `rejection_reason` vacío/blanco, el backend responde 422 con **"El motivo de rechazo es obligatorio"**.
- Un rechazo válido envía `{"status": "rejected", "rejection_reason": "<motivo>"}`, guarda el motivo, actualiza el registro local e invalida el contador del sidebar.
- El solicitante ve el motivo en `/portal/profile` debajo del skill o certificación rechazada con la etiqueta **"Motivo:"**.

### Verificación de `17-P-01` en Formación · 2026-12-14

El contador de **Formación** solo muestra un entero positivo después de una lectura exitosa. Si falla, la pestaña **Validar** permite reintentar sin mostrar la cifra anterior. Las pruebas de regresión cubren la etiqueta accesible, el cambio de usuario o rol, el menú oculto o bloqueado, la carga, el error y el total cero. Usan renderizado estático con datos simulados y un `QueryClient` real para comprobar la invalidación de la clave después de ambas decisiones sobre habilidades y certificaciones.

Desde `PY-MK/frontend`, ✅ pasó `node --test --test-isolation=none tests/sidebar.mjs`.

```text
✔ La gerencia conserva la secuencia completa sin duplicar destinos ni las órdenes del técnico (468.84ms)
✔ Formación comparte el contador con Validar y separa a dos superadministradores (452.162ms)
✔ El perfil, el menú y el bloqueo de Formación descartan el total incluso con caché (1156.2254ms)
✔ Cero, carga y error de actualización no anuncian una cifra anterior (663.0084ms)
✔ Aprobar o rechazar habilidades y certificaciones invalida la clave que observa Formación (190.2477ms)
✔ Ocultar un hijo mantiene a sus hermanos y elimina los encabezados vacíos (289.9932ms)
✔ El colaborador ve su trabajo. Los otros dos perfiles se quedan en el portal (259.9843ms)
✔ Un menú anterior, de otra sesión o con error deja la barra sin destinos (183.471ms)
✔ Revisiones pertenece a Sec. Modo, familias y cápsulas solo pueden reducir el menú (243.2158ms)
✔ Desde un detalle se activa solo el destino del perfil, incluso con la barra compacta (942.0733ms)
✔ El editor reúne grupos intercalados sin fusionar los controles por rol (158.6493ms)
✔ La preferencia Sec se suspende para el carnalito, sin ocultar su proyecto Dev ni perder el filtro explícito (500.1426ms)
✔ Sin selector por rol, línea única o menú pendiente e incoherente, el modo efectivo es Todo (1240.4833ms)
✔ Si el almacenamiento está restringido se conserva en memoria la elección de administración (404.4908ms)
ℹ tests 14
ℹ suites 0
ℹ pass 14
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8282.4705
```

| Verificación local | Resultado |
|---|---|
| `node node_modules/eslint/bin/eslint.js --max-warnings 0 'src/lib/hooks/use-pending-approvals.ts' 'src/components/dashboard/sidebar.tsx' 'src/app/(admin)/dashboard/formacion/page.tsx' 'tests/sidebar.mjs'` | ✅ Pasó. Código de salida `0`, sin salida de consola. |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false` | ✅ Pasó. Código de salida `0`, sin salida de consola. |
| Navegación contra un servidor en ejecución | ⏭️ No se ejecutó en estas pruebas locales. El frontend se verificó con consultas simuladas y el backend por separado. |

✅ Pasaron también las comprobaciones de integración de la rama. La salida final de la suite de frontend, TypeScript y ESLint fue

```text
ℹ tests 252
ℹ suites 0
ℹ pass 252
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 34992.9526
TSC_EXIT=0
ESLINT_EXIT=0
```

✅ Pasaron las pruebas de `PY-MK/backend/tests/test_approval_pending_count_and_rejection_reason.py` con dos advertencias.

```text
4 passed, 2 warnings in 6.76s
```

---

## Pendientes detectados

| # | Pendiente | Prioridad | Detalle |
|---|-----------|-----------|---------|
| ~~17-P-01~~ | ~~**Contador de pendientes en el sidebar**~~ | — | ✅ **Resuelto 2026-08-08** con `/skills/approvals/pending-count`. Verificación adicional del 2026-12-14 en **Formación** y **Validar** con `frontend/tests/sidebar.mjs` (puntos 15 a 17). |
| ~~17-P-02~~ | ~~Rechazo con motivo obligatorio~~ | — | ✅ **Resuelto 2026-08-08** — validación backend/UI, persistencia en skills y certificaciones, motivo visible al solicitante y evidencia en audit log |
| 17-P-03 | Aprobación en lote | 🟡 Media | Verificar 20 skills exige 20 clics |
| ~~17-P-04~~ | ~~**Re-verificación al editar**~~ | — | ✅ **Resuelto 2026-08-06** junto con `21-P-01` — mismo fix, `app/common/verification.py` |
| ~~17-P-05~~ | ~~**Expiración automática de certificaciones**~~ | — | ✅ **Resuelto 2026-08-06** junto con `21-P-02` — mismo fix, campos derivados en el schema |
| 17-P-06 | Notificación al declarante | 🟢 Baja | El colaborador no se entera de la resolución |

---

## ✅ Riesgo cerrado — 2026-08-06

**`17-P-04` era un agujero de integridad real.** El flujo `declarar → aprobar → editar` permitía elevar una capacidad ya verificada sin pasar de nuevo por revisión. Como el directorio de colaboradores es material de cara al cliente, comprometía la confiabilidad del dato.

**Cerrado** con `app/common/verification.py`. La regla vive en un único sitio para que skills y certificaciones no puedan divergir:

- Editar un campo material de un registro `approved` lo devuelve a `pending` y limpia `verified_by` / `verified_at`
- Reenviar el mismo valor **no** revoca — guardar un formulario sin tocarlo no penaliza al colaborador
- Un registro `rejected` no asciende a `pending` por una edición
- La revocación queda en el audit log con los campos que la motivaron

**Fix propuesto:** en `PUT /skills/user-skills/{id}` y en el equivalente de certificaciones, si el registro está en `approved` y cambia `skill_id`, `level` o `name`, forzar `status = pending` y limpiar `verified_by` / `verified_at`.

# Implementación — Módulo Alertas

> Basado en: `PLANIFICACION/18-MODULO-ALERTAS.md`
> Documentado retroactivamente: 2026-08-05 (módulo ya construido)

---

## Checklist de implementación

### Motor de alertas derivadas

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | `GET /alerts/active` con filtro opcional `client_id` | ✅ | `modules/alerts/routers/router.py:31` |
| 2 | Alerta `license_expired` (integración con licencia vencida) | ✅ | `router.py:_license_expired_alerts` |
| 3 | Alerta `critical_finding_open` | ✅ | `router.py:_critical_finding_alerts` |
| 3b | Alerta `critical_device_offline` | ✅ | `router.py:_critical_device_offline_alerts` |
| 4 | Alerta `ticket_overdue` al superar `overdue_days` (7 días por defecto) | ✅ | `router.py:_ticket_overdue_alerts` |
| 5 | Supresión: hallazgo con ticket **o** recomendación no alerta | ✅ | `router.py` → sets `ticketed` / `recommended` |
| 6 | Orden critical → warning → info impuesto por el backend | ✅ | `router.py:53-55` |
| 7 | Severidad derivada del nivel del hallazgo | ✅ | `critical` si CRITICAL, `warning` si HIGH |
| 8 | **Sin tabla `alerts`** — todo se calcula al vuelo | ✅ | Verificado: no existe modelo de alerta |

### Refresh en batch

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 9 | `POST /alerts/refresh` restringido a super_admin | ✅ | `router.py:69` |
| 10 | Integraciones con licencia vencida → `status = "risk"` | ✅ | `router.py:85-95` |
| 11 | Dispositivos sin revisión durante `no_review_days` (30 días por defecto) → `pending_review` | ✅ | `router.py:refresh_alerts` |
| 12 | Exclusión de devices `retired` / `inactive` | ✅ | `_INACTIVE_DEVICE` |
| 13 | Registro en audit log con conteos | ✅ | `AuditService(db).record(..., "alerts.refresh", ...)` |
| 14 | Respuesta con `integrations_marked_risk` + `devices_marked_pending_review` | ✅ | `schemas/alert.py` |

### Frontend

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 15 | Campana de alertas en el panel | ✅ | `components/dashboard/topbar.tsx` monta `NotificationCenter` de `alerts-widget.tsx`. |
| 16 | WebSocket con consulta de respaldo cada 60 segundos | ✅ | #291 (`56685ff`). `use-alerts-socket.ts` y `alerts-widget.tsx` sustituyen el antiguo control de actualización periódica. |
| 17 | Mensajes ya redactados en español desde el backend | ✅ | `router.py` (f-strings en español) |
| 18 | Alertas no visibles para el rol `client` | ✅ | `require_roles` excluye CLIENT |

---

## Pendientes detectados

| # | Pendiente | Prioridad | Detalle |
|---|-----------|-----------|---------|
| ~~18-P-01~~ | ~~**WebSocket en lugar de polling**~~ | — | ✅ **Resuelto 2026-12-02**: `alerts-widget.tsx` consulta cada 60 s solo como respaldo. `use-alerts-socket.ts` actualiza la caché de React Query desde la primera lista válida y reintenta con espera creciente de 1 a 30 s. Al salir de la página o desmontar la campana, cierra el socket y cancela sus temporizadores. Ver evidencia abajo. |
| ~~18-P-02~~ | ~~**Umbrales configurables por organización**~~ | — | ✅ **Resuelto 2026-08-09**: el motor lee `organization_alert_thresholds` mediante `get_alert_thresholds()`. Si no hay fila para la organización, usa defaults `overdue_days = 7` y `no_review_days = 30`. Validado con `tests/test_alert_thresholds.py`: defaults, update por admin, 403 para colaborador, validación positiva, aplicación sin reinicio y aislamiento multi-tenant |
| 18-P-03 | Alerta de certificación por vencer | 🟡 Media | `17-P-05` ya calcula `days_until_expiry` y `effective_status`. Falta incluir el aviso anticipado en `compute_active_alerts`. |
| ~~18-P-04~~ | ~~**Alerta de dispositivo crítico caído**~~ | — | ✅ **Resuelto 2026-08-09**: nuevo helper derivado `_critical_device_offline_alerts()` (mismo patrón sin tabla `alerts` que el resto del motor) — dispositivos con `criticality == "critical"` y `status == "offline"` aparecen en `GET /alerts/active` con `severity: "critical"` en la siguiente lectura, sin esperar `/alerts/refresh`. No se toca `_INACTIVE_DEVICE` ni el mecanismo de refresh en batch. Validado con `tests/test_critical_device_alerts.py`: dispositivo crítico offline dispara la alerta, no crítico offline no la dispara, crítico pero online tampoco |
| 18-P-05 | Alerta de garantía vencida | 🟢 Baja | Requiere el campo `warranty_expires_at`, aún no implementado |
| 18-P-06 | Notificación por correo de alertas críticas | 🟡 Media | Hoy solo se ven entrando al dashboard. Conecta con la idea "SOC as a report" |
| 18-P-07 | Job programado para `refresh` | 🟡 Media | Requiere ejecución manual por super_admin; debería correr por cron nocturno |

---

## Observación de diseño

La decisión de **no persistir alertas** es acertada y hay que preservarla: elimina las alertas zombi y la necesidad de un flujo de "cerrar alerta". El costo es que no existe histórico — no se puede responder "¿cuántas alertas críticas tuvimos en julio?".

Si se necesita esa métrica, la vía correcta es una tabla `alert_snapshots` que guarde el conteo diario por tipo y severidad, **sin** convertir las alertas en entidades gestionables.

---

## ✅ Campana de alertas por WebSocket — 2026-12-02

- **TypeScript:** `node node_modules/typescript/bin/tsc --noEmit -p .` → salida vacía, código 0.
- **ESLint:** `node node_modules/eslint/bin/eslint.js src/components/dashboard/alerts-widget.tsx src/lib/hooks/use-alerts-socket.ts --max-warnings=0` → salida vacía, código 0.
- **Simulación local en Node:** WebSocket y temporizadores simulados con un `QueryClient` real. Comprobó la configuración del respaldo antes del primer mensaje y después de una caída, que una respuesta HTTP en vuelo no sobrescribe el dato recibido, la reconexión de 1 a 30 s y la limpieza al salir o desmontar.
- **Integración con servidor real:** no se ejecutó; la verificación de comportamiento usó la simulación local.

---

## ✅ Umbrales configurables por organización — 2026-08-09

`18-P-02` queda cerrado por la implementación backend registrada en `a1ac5e8`.

**Cambios verificables:**

- `modules/alerts/routers/router.py` ya no usa constantes hardcodeadas para tickets vencidos ni revisión de dispositivos; consulta los umbrales de la organización actual
- `GET /alerts/thresholds` devuelve la configuración efectiva para la organización autenticada
- `PUT /alerts/thresholds` persiste `overdue_days` y `no_review_days` por `organization_id`
- El refresh batch usa `no_review_days`; `GET /alerts/active` usa `overdue_days`
- Los cambios se auditan con `alerts.thresholds.update`

**Comportamiento con valores por defecto:**

| Configuración de la organización | Ticket vencido | Device sin revisión |
|---|---:|---:|
| Sin registro en `organization_alert_thresholds` | 7 días | 30 días |
| Con registro propio | Valor `overdue_days` de la organización | Valor `no_review_days` de la organización |

**Prueba ejecutada:**

```bash
docker run --rm -v /home/m4rk/workspace/worktrees/issue-8-backend/PY-MK/backend:/app -w /app python:3.12-slim sh -c 'pip install -q -r requirements.txt && PYTHONPATH=. pytest -q tests/test_alert_thresholds.py'
```

**Resultado:** `6 passed, 28 warnings`.

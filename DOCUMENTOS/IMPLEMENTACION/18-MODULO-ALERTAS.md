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
| 3c | Alerta `certification_expiring` | ✅ | `router.py:_certificate_alerts` |
| 4 | Alerta `ticket_overdue` al superar `overdue_days` (7 días por defecto) | ✅ | `router.py:_ticket_overdue_alerts` |
| 5 | Supresión: hallazgo con ticket **o** recomendación no alerta | ✅ | `router.py` → sets `ticketed` / `recommended` |
| 6 | Orden critical → warning → info impuesto por el backend | ✅ | `router.py:53-55` |
| 7 | Severidad derivada del nivel del hallazgo | ✅ | `critical` si CRITICAL, `warning` si HIGH |
| 8 | **Sin tabla `alerts`** — todo se calcula al vuelo | ✅ | Verificado: no existe modelo de alerta |

### Refresh en batch

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 9 | `POST /alerts/refresh` restringido a super_admin | ✅ | `routers/router.py:refresh_alerts` |
| 10 | Integraciones con licencia vencida → `status = "risk"` | ✅ | `services/refresh.py` |
| 11 | Dispositivos sin revisión durante `no_review_days` (30 días por defecto) → `pending_review` | ✅ | `services/refresh.py:refresh_organization` |
| 12 | Exclusión de devices `retired` / `inactive` | ✅ | `refresh.INACTIVE` |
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
| ~~18-P-03~~ | ~~Aviso de certificación por vencer~~ | — | ✅ 2026-12-14 · La campana y el panel de Inicio avisan de certificaciones aprobadas vigentes con 0 a 60 días completos restantes. El colaborador ve las suyas y los administradores las de su equipo visible. El aviso lleva a la pestaña correspondiente de Formación. Ver evidencia al final. |
| ~~18-P-04~~ | ~~**Alerta de dispositivo crítico caído**~~ | — | ✅ **Resuelto 2026-08-09**: nuevo helper derivado `_critical_device_offline_alerts()` (mismo patrón sin tabla `alerts` que el resto del motor) — dispositivos con `criticality == "critical"` y `status == "offline"` aparecen en `GET /alerts/active` con `severity: "critical"` en la siguiente lectura, sin esperar `/alerts/refresh`. No se toca `_INACTIVE_DEVICE` ni el mecanismo de refresh en batch. Validado con `tests/test_critical_device_alerts.py`: dispositivo crítico offline dispara la alerta, no crítico offline no la dispara, crítico pero online tampoco |
| ~~18-P-05~~ | ~~Alerta de garantía vencida~~ | — | ✅ Equipo con garantía vencida al día siguiente en Lima. Ver pruebas al final. |
| 18-P-06 | Notificación por correo de alertas críticas | 🟡 Media | Hoy solo se ven entrando al dashboard. Conecta con la idea "SOC as a report" |
| ~~18-P-07~~ | ~~Barrido programado~~ | — | ✅ [Reloj de Lima](../../PY-MK/backend/app/modules/alerts/services/schedule.py) y [barrido por organización](../../PY-MK/backend/app/modules/alerts/services/refresh.py). Activación explícita. |

---

## Observación de diseño

La decisión de **no persistir alertas** es acertada y hay que preservarla: elimina las alertas zombi y la necesidad de un flujo de "cerrar alerta". El costo es que no existe histórico — no se puede responder "¿cuántas alertas críticas tuvimos en julio?".

Si se necesita esa métrica, la vía correcta es una tabla `alert_snapshots` que guarde el conteo diario por tipo y severidad, **sin** convertir las alertas en entidades gestionables.

---

## 18-P-06 · Preparación manual del correo · 2026-12-16

**Avance parcial.** En la campana, «Preparar correo de alertas críticas» permite revisar y copiar el asunto y el cuerpo por separado. El envío sigue pendiente de habilitación explícita. La aplicación no abre un cliente de correo, no asigna destinatarios ni guarda el borrador.

[La campana](../../PY-MK/frontend/src/components/dashboard/alerts-widget.tsx) cuenta licencias vencidas, hallazgos críticos abiertos y dispositivos críticos sin conexión. Aplica los permisos y el filtro de línea antes del límite de seis filas. Cuenta una sola vez cada combinación de tipo y entidad. Usa cantidades y frases fijas para que los mensajes de los avisos, nombres e identificadores queden fuera del texto copiado.

Si falla la lectura o faltan permisos, el resumen afectado deja de estar disponible. La primera lectura HTTP de respaldo debe confirmar los datos de la caché. Si falla el portapapeles, se puede seleccionar el texto o reintentar la copia.

### Verificación local del borrador

✅ [Pruebas del resumen](../../PY-MK/frontend/tests/resumen-alertas.mjs) y regresión de la campana desde `PY-MK/frontend`. Dependencias locales con el mismo `package-lock.json`. TypeScript y ESLint se ejecutaron antes del ajuste de ancho. Tras ese ajuste se repitieron las pruebas de Node y del navegador.

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
TSC_EXIT=0
node node_modules/eslint/bin/eslint.js src/components/dashboard/alerts-widget.tsx tests/resumen-alertas.mjs --max-warnings=0
ESLINT_EXIT=0
node --test --test-isolation=none tests/resumen-alertas.mjs tests/avisos-ordenes.mjs tests/avisos-validacion.mjs
ℹ tests 19
ℹ suites 0
ℹ pass 19
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 14386.8841
TEST_EXIT=0
DIFF_EXIT=0
```

✅ Regresión de un equipo con una garantía vencida, una desconexión crítica y una copia de esta última. Se muestran dos avisos y se incluye una sola alerta en el borrador. Al añadir el caso se repitieron los tres archivos de pruebas.

```text
✔ Una garantía vencida y una desconexión del mismo equipo solo aportan una alerta crítica (50.3939ms)
ℹ tests 20
ℹ pass 20
ℹ fail 0
ℹ skipped 0
ℹ duration_ms 3398.945
TEST_EXIT=0
```

❌ El primer recorrido móvil detectó desborde horizontal (`AssertionError: 56`, `BROWSER_EXIT=1`). Se limitó la cuadrícula de la lista al ancho de la campana.

✅ Segundo recorrido en Edge con componentes reales, respuestas y portapapeles simulados, y red bloqueada. Se comprobó la apertura con Enter, la copia del asunto, el error y reintento de copia del cuerpo, el cambio de línea, la pérdida de acceso y el retorno del foco con Escape.

```text
Edge 159.0.4402.55
390 light activas 9, visibles 6, críticas 8, cambio de línea 1, copias 2 desborde 0 red 0 errores 0
1440 dark activas 9, visibles 6, críticas 8, cambio de línea 1, copias 2 desborde 0 red 0 errores 0
BROWSER_EXIT=0
```

⏭️ No se ejecutaron envíos ni conexiones a servicios reales. La prueba se limitó a preparar el borrador local. La compilación completa, el resto de las pruebas y los escáneres del repositorio quedan para el CI del PR.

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

## 18-P-03 · Aviso de certificación por vencer · 2026-12-14

La campana y el panel de Inicio avisan de certificaciones aprobadas vigentes con 0 a 60 días completos restantes. El colaborador ve las suyas y los administradores las de su equipo visible. El aviso lleva a la pestaña correspondiente de Formación.

El motor compartido por HTTP y WebSocket exige lectura de Formación. Filtra por organización, línea y persona activa. Una renovación aprobada de la misma persona, nombre y emisor sustituye al registro anterior. Las consultas por cliente omiten certificaciones. No se genera correo ni se copian adjuntos. El plazo coincide con `AVISO_DIAS` de Formación.

### Evidencia de la rama

- ❌ Primera comprobación. El caso de acceso solo a Inicio y Formación mostró `Aún no tienes módulos visibles en esta vista.` (`BEFORE_EXIT=1`). Se habilitó Operaciones como vista de respaldo para los avisos sin pedir métricas ajenas. Pasó la prueba de regresión.
- ✅ Backend con organizaciones ficticias y SQLite temporal. Archivos de prueba en `PY-MK/backend/tests` (`test_certification_alerts.py`, `test_alerts_websocket.py`, `test_certifications_expiry.py`, `test_alert_thresholds.py`, `test_critical_device_alerts.py`, `test_modulos_por_persona.py`).
- ✅ Frontend con `node --test --test-concurrency=2 "tests/*.mjs"`, `tsc --noEmit --incremental false` y `eslint . --max-warnings 0`.

```text
85 passed, 8 warnings in 98.69s (0:01:38)
ℹ tests 270
ℹ suites 0
ℹ pass 270
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 29240.2297
TSC_EXIT=0
ESLINT_EXIT=0
```

✅ Navegador aislado con componentes reales, transporte simulado y red bloqueada.

```text
Edge 159.0.4402.55
390px light | Enter > Tab > Escape | Equipo y Mis certificaciones | rol admin sin permiso: 0 enlaces | desborde 0px | red 0 | errores 0
1440px dark | Enter > Tab > Escape | Equipo y Mis certificaciones | rol admin sin permiso: 0 enlaces | desborde 0px | red 0 | errores 0
FORMACION_NAV_EXIT=0
```

⏭️ Sin ejecución local de la compilación completa, los escáneres del repositorio y el recorrido de extremo a extremo contra un servidor real. Esas puertas corren en el CI del PR. El entorno de producción queda en pausa.

## 18-P-07 · Barrido diario opcional

✅ Pasaron en SQLite temporal las pruebas de `alert_schedule`, `alert_refresh`, `critical_device_alerts`, `alert_thresholds`, `alerts_websocket`, `certification_alerts` y `personal_review_alerts`. Incluyen día local, interrupción por señal simulada, reloj corregido, dos umbrales, empresa inactiva, no duplicación, reversión selectiva y reintento.

```text
======================= 51 passed, 2 warnings in 16.22s =======================
```

⏭️ No se probó contención concurrente en PostgreSQL. SQLite no reproduce el bloqueo de fila. El proceso real permanece apagado y las pruebas no modifican datos reales.

### 18-P-05 · Garantías en el inventario y el panel · 2026-12-16

El campo opcional `warranty_expires_at` es una fecha de calendario. Omitirlo en una edición conserva el valor y enviar `null` lo borra. El último día de garantía se cuenta completo en Lima. A medianoche del día siguiente, la próxima lectura de `GET /alerts/active` incluye `warranty_expired` con gravedad `warning`. Una renovación elimina el aviso en la siguiente lectura. Equipos inactivos, retirados o sin fecha quedan fuera. La caída de un equipo crítico sigue generando su propio aviso.

El filtro de dispositivos conserva el alcance del usuario y del cliente solicitado. Se comprobaron alta, edición, borrado de fecha, formatos incorrectos, límites por sede e integración, organización ajena, colaborador sin acceso y cambio de día en Lima. La interfaz invalida la caché de alertas tras guardar y muestra la fecha sin convertirla a la zona del navegador.

El cambio de esquema es aditivo y admite filas anteriores. La revisión `20261222_04` se probó exclusivamente en memoria. Para integrar, comprobar que sigue habiendo una sola cabeza Alembic. La aplicación de la migración a una base persistente queda fuera de la prueba.

**Evidencia del backend**

```text
python -B -m alembic heads
20261222_04 (head)

python -B -m pytest -q -p no:cacheprovider --disable-warnings --tb=short tests/test_device_warranty.py tests/test_critical_device_alerts.py tests/test_alert_refresh.py tests/test_alerts_websocket.py tests/test_alert_thresholds.py tests/test_catalog_device_detail.py tests/test_catalog_devices.py tests/test_device_configs.py
======================= 45 passed, 2 warnings in 32.55s =======================
```

**Evidencia del frontend**

La instalación sin red encontró `npm error code ENOTCACHED` para `zustand-4.5.7.tgz`. Se usaron dependencias locales de otra copia con el mismo lockfile, en lectura. Se retiró el enlace temporal.

```text
TZ=America/Lima node --test --test-concurrency=2 tests/device-warranty.mjs tests/avisos-ordenes.mjs
ℹ tests 13
ℹ suites 0
ℹ pass 13
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 7316.8309

TZ=Pacific/Kiritimati node --test tests/device-warranty.mjs
ℹ tests 2
ℹ suites 0
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8217.0627

TSC_EXIT=0
ESLINT_EXIT=0
```

**Prueba de interacción.** Se probó la pantalla con sus componentes de React y respuestas simuladas, bloqueando la red. Alta, edición y borrado mediante teclado.

```text
Edge 159.0.4402.55
390 light America/Lima ['2028-02-29', '2029-01-01', None] desborde 0 red 0 errores 0
1440 dark Pacific/Kiritimati ['2028-02-29', '2029-01-01', None] desborde 0 red 0 errores 0
BROWSER_EXIT=0
```

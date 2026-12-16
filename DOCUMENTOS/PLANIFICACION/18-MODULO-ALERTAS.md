# Módulo: Alertas y Notificaciones

**Ruta:** campana de la barra superior del panel. La bandeja de `/dashboard` incorpora alertas cuando está activa la cápsula `telemetria`.
**Acceso:** `super_admin`, `admin`, `collaborator` · el `refresh` es exclusivo de `super_admin`
**Backend:** `modules/alerts` · prefijo `/alerts`

---

## ¿Qué es?

Motor de alertas **derivadas**. No existe una tabla `alerts`: cada alerta se calcula al vuelo cruzando el estado real de integraciones, hallazgos y tickets. Si la condición desaparece, la alerta desaparece sola — no hay que "cerrarla" a mano ni queda basura acumulada.

Resuelve el problema clásico de las bandejas de alertas: alertas zombis que nadie limpia y que terminan generando fatiga.

---

## Tipos de alerta

| Tipo | Severidad | Condición que la dispara |
|---|---|---|
| `license_expired` | 🔴 critical | Integración con `license_expires_at` anterior a hoy |
| `critical_finding_open` | 🔴 critical / 🟡 warning | Hallazgo `critical` o `high` en estado `open` **sin ticket ni recomendación asociada** |
| `ticket_overdue` | 🟡 warning | Ticket `open` o `in_progress` que supera `overdue_days` desde `opened_at` |
| `certification_expiring` | 🟡 warning | Certificado aprobado, vigente y con 60 días completos restantes o menos. |
| `critical_device_offline` | 🔴 critical | Dispositivo de criticidad `critical` en estado `offline`. Aparece en la siguiente lectura. |

La severidad de `critical_finding_open` es `critical` si el hallazgo es `critical`, y `warning` si es `high`.

### Orden de presentación
Siempre `critical` → `warning` → `info`. El orden lo impone el backend, no la UI.

---

## Umbrales configurados

| Parámetro | Valor predeterminado | Significado |
|---|---|---|
| `overdue_days` | 7 | Días para considerar un ticket vencido |
| `no_review_days` | 30 | Días sin revisión para marcar un dispositivo |
| `refresh.INACTIVE` | `retired`, `inactive` | Estados excluidos del barrido |

---

## Endpoints

### `GET /alerts/active`
Devuelve las alertas vigentes. Admite `client_id` opcional para acotar a un cliente. **Solo lectura, sin efectos secundarios.**

### `/alerts/ws`
La campana recibe por WebSocket la lista de alertas activas. Mientras falta la primera lista válida o se restablece la conexión usa `GET /alerts/active` cada 60 segundos.

### `GET /alerts/thresholds` y `PUT /alerts/thresholds`
Permiten consultar y actualizar los dos plazos por organización. El valor predeterminado se usa cuando falta configuración propia.

### `POST /alerts/refresh`
Acción en **batch que sí muta datos** — por eso está restringida a `super_admin`:

1. Integraciones con licencia vencida → `status = "risk"`
2. Dispositivos cuya integración no tiene una revisión con `executed_at` dentro del plazo `no_review_days` → `status = "pending_review"`

Devuelve el conteo de registros afectados y **deja constancia en el audit log** con la acción `alerts.refresh`.

---

## Funcionalidades

- Widget de alertas en el dashboard con conteo por severidad
- Filtro por cliente
- Actualización de la caché de TanStack Query con la lista recibida por WebSocket y reconexión automática.
- Mensajes redactados en español, listos para mostrar sin transformación en la UI

---

## Acciones disponibles

| Acción | super_admin | admin | collaborator | client |
|---|:---:|:---:|:---:|:---:|
| Ver alertas activas | ✅ | ✅ | ✅ | ❌ |
| Filtrar por cliente | ✅ | ✅ | ✅ | ❌ |
| Ejecutar refresh en batch | ✅ | ❌ | ❌ | ❌ |

---

## Reglas de negocio

1. **La alerta no se persiste, se deriva.** Corregida la causa, deja de aparecer.
2. Un hallazgo crítico con ticket **o** con recomendación ya no alerta — se asume gestionado.
3. `refresh` degrada el estado de integraciones y dispositivos: es una operación con consecuencias visibles, y por eso queda auditada.
4. El cliente **nunca** ve alertas internas: son de operación, no de cara al cliente.
5. Cambiar los plazos afecta la siguiente consulta de tickets vencidos y la siguiente ejecución del barrido de dispositivos.

---

## Barrido programado por organización

El servicio opcional `python -m app.modules.alerts.daily --enable` debe permanecer activo. La hora predeterminada son las 02:00 de Lima. Se puede elegir otra hora local entera con `--hour`. No se ejecuta al iniciar. Si la hora ya llegó, espera al día siguiente. La API no inicia el proceso y la instalación de este cambio no lo habilita.

La fecha de licencia es inclusiva. Una integración pasa a riesgo el día siguiente en Lima. Se excluyen integraciones y dispositivos retirados o inactivos. Para las revisiones se compara el instante UTC con los días configurados por cada organización.

Cada organización activa tiene su propia transacción. PostgreSQL bloquea su fila antes de comprobar el registro `alerts.refresh.scheduled` del día local. Se confirman los cambios y la auditoría juntos. Una falla revierte esa organización y permite continuar con las demás. No hay reintento en bucle. La ejecución manual sigue reservada a `super_admin` y se audita por separado.

## Pendientes

El inventario permite registrar el último día de garantía. Los equipos vigentes con garantía vencida generan un aviso desde el día siguiente en Lima. Queda pendiente el [correo de alertas críticas, 18-P-06](../IMPLEMENTACION/18-MODULO-ALERTAS.md).

## Aviso de certificación por vencer · 18-P-03

La campana y el panel de Inicio avisan de certificaciones aprobadas vigentes con 0 a 60 días completos restantes. El colaborador ve las suyas y los administradores las de su equipo visible. El aviso lleva a la pestaña correspondiente de Formación.

El motor compartido por HTTP y WebSocket exige lectura de Formación. Filtra por organización, línea y persona activa. Una renovación aprobada de la misma persona, nombre y emisor sustituye al registro anterior. Las consultas por cliente omiten certificaciones. No se genera correo ni se copian adjuntos. El plazo coincide con `AVISO_DIAS` de Formación.

# 36 - Módulo de órdenes de trabajo

> Plan del 2026-11-26 · Diseño validado en #119. Primera entrega integrada en #129, #167, #202 y #204. Revisión del 2026-12-14.
> Primer caso del método de entrega de NinjaSec: un portal para empresas de
> servicios técnicos (aire acondicionado, cámaras, redes, ascensores…).
> Checklist: [`IMPLEMENTACION/36`](../IMPLEMENTACION/36-MODULO-ORDENES-DE-TRABAJO.md).

## Objetivo

Que una empresa que manda técnicos a atender clientes lleve en la plataforma
lo que hoy lleva en un Excel y en WhatsApp:

```
solicitud → cotización → aprobación del cliente → orden de trabajo
         → asignación de técnico → ejecución → conformidad → cierre
```

Cada empresa es una **organización** (tenant). Sus clientes ya existen en
`clients` y `client_sites`; sus técnicos son usuarios `collaborator`.

## Después de la primera entrega

- **36-P-07** · ~~Añadir el RUC del cliente~~ se resolvió con [03-P-07](../IMPLEMENTACION/03-MODULO-CLIENTES.md) en #229. Conciliar pedidos históricos según el procedimiento de 36-P-07. Queda pendiente validar el libro definitivo antes de cualquier carga real.
- **36-P-08** · Revisión del borrador por gerencia y avisos de vencimiento y asignación. Ver las reglas de R-08 y las pruebas del módulo.

Siguen fuera de alcance la facturación electrónica (se conserva la lista «para facturar»), la aplicación móvil nativa, el almacén, los repuestos, las rutas y la geolocalización.

## Roles

No se crea ningún rol (#119).

| Rol | Quién es | Ve |
| --- | --- | --- |
| `super_admin` | NinjaSec | Todo |
| `admin` | Gerencia y coordinación | Todo lo de su organización |
| `collaborator` | Técnico | **Solo las órdenes que le asignaron** |
| `client` | Usuario del cliente | Solo lo de su `client_id`, y de las cotizaciones solo las enviadas |

## Reglas

| Regla | Enunciado |
| --- | --- |
| R-01 | Un técnico solo puede ver las órdenes que le asignaron. Cualquier otra → **404**, no 403 |
| R-02 | Todo dato lleva `organization_id`; otra organización → 404 |
| R-03 | El cliente solo ve lo de su `client_id`; de una cotización, nunca un borrador |
| R-04 | Una cotización aprobada no se edita: se crea una versión nueva |
| R-05 | Aprueba o rechaza el cliente desde el portal; si lo registra un `admin`, con nota obligatoria |
| R-06 | Al aprobarse una cotización se crea una orden, una sola (`UNIQUE (quote_id)`) |
| R-07 | Solo se asigna a un `collaborator` activo de la misma organización |
| R-08 | Cuando el total con impuestos supera el tope de su moneda, el envío requiere visto bueno interno. |
| R-09 | Una cotización vencida no se aprueba |
| R-10 | Todo cambio de estado deja un `work_events` y un `AuditService.record`, en la misma transacción |
| R-11 | Cancelar una orden exige nota y solo antes de empezar |
| R-12 | Si el cliente observa la entrega, la orden vuelve a `in_progress` con la observación |
| R-13 | Solo el técnico asignado inicia, pausa y termina |
| R-14 | El técnico no ve montos |

## Estados y transiciones

La tabla es código: `app/modules/work_orders/services/states.py`
(`TRANSITIONS`, `can_transition`, `requires_note`). Actores: `admin`,
`client`, `assignee` (el técnico asignado), `system`.

| Entidad | Desde → hasta | Actor | Nota |
| --- | --- | --- | --- |
| `work_request` | — → `new` | admin, client | |
| | `new` → `reviewing` | admin | |
| | `reviewing` → `quoted` | system | |
| | `reviewing` → `discarded` | admin | obligatoria |
| | `quoted` → `converted` | system | |
| | `quoted` → `reviewing` | system | |
| `quote` | — → `draft` | admin | |
| | `draft` → `sent` | admin | |
| | `sent` → `approved` | client, admin | obligatoria si admin |
| | `sent` → `rejected` | client, admin | obligatoria si admin |
| | `sent` → `expired` | system | |
| | `sent`, `expired` → `superseded` | system | |
| `work_order` | — → `pending_assignment` | system | |
| | `pending_assignment`, `assigned` → `assigned` | admin | |
| | `assigned` → `in_progress` | assignee | |
| | `in_progress` → `on_hold` | assignee | obligatoria |
| | `on_hold` → `in_progress` | assignee | |
| | `in_progress` → `completed` | assignee | obligatoria |
| | `completed` → `accepted` | client, admin | obligatoria si admin |
| | `completed` → `in_progress` | client | obligatoria (R-12) |
| | `accepted` → `closed` | admin | |
| | `pending_assignment`, `assigned` → `cancelled` | admin | obligatoria |

## Datos

Migración `20261203_01`. Cinco tablas nuevas, todas con
`organization_id NOT NULL`; el aislamiento lo hace el servicio y lo prueban
las pruebas de acceso (sin FK compuestas, #119).

| Tabla | Claves y restricciones |
| --- | --- |
| `work_requests` | `client_id`, `site_id`; `CHECK` de estado y prioridad |
| `quotes` | `request_id`; `UNIQUE (request_id, version)`; índice único parcial: una sola en `draft` o `sent` por solicitud; `total = subtotal + tax` |
| `quote_items` | `quote_id`; `quantity > 0`, `unit_price >= 0`; tipo `labor`, `material`, `travel` |
| `work_orders` | `quote_id` **único**; `UNIQUE (organization_id, number)`; técnico obligatorio salvo en `pending_assignment` y `cancelled`; índice `(organization_id, assigned_to, status)` para R-01 |
| `work_events` | Historial de las tres entidades: exactamente uno de `request_id`, `quote_id`, `work_order_id`; `internal` oculta la nota al cliente |

Por qué no reutilizar `service_requests` (formulario público, sin
`organization_id`) ni `support_tickets` (soporte posventa con su propio
ciclo): mezclarlos rompe dos flujos que funcionan.

## Trazabilidad

| Regla | Prueba |
| --- | --- |
| R-01, R-02, R-03, R-07, R-14 | `tests/test_work_orders_access.py` (#121) |
| R-04, R-05, R-09, R-11, R-12, R-13 | `tests/test_work_order_states.py` (#122) y `tests/test_work_orders_flow.py` (#121) |
| R-06, R-10 | `tests/test_work_orders_flow.py` (#121) |

## 36-P-08 · Revisión y avisos

1. En **Solicitudes y cotizaciones → Topes de revisión**, el superadmin activa soles, dólares o ambos por organización. Cada moneda empieza sin tope. Se compara el total calculado por el servidor, incluido el IGV si corresponde. Un monto igual al tope puede enviarse directamente.
2. El administrador con edición guarda el borrador y solicita la revisión. **En gerencia** reúne las revisiones pendientes. Mientras se revisa, se bloquean los cambios y el envío. El superadmin o un administrador con edición y el permiso **Revisar cotizaciones por monto** pueden aprobar o devolver. Se excluyen al autor y a la última persona que editó. Antes de activar un tope, confirmar que exista un segundo revisor habilitado.
3. La devolución exige motivo y una corrección antes de pedir revisión nuevamente. Un borrador vencido se puede devolver. Editar invalida el visto bueno. Cambiar el tope solo reinicia los borradores de esa moneda en la misma organización. Un formulario anterior recibe `409` y muestra una copia temporal de la edición en conflicto.
4. Aprobar internamente permite enviar. El cliente recién ve la cotización enviada, sin notas de gerencia. La orden nace al registrar su aceptación, según R-05 y R-06.
5. La campana y el inicio muestran cotizaciones enviadas que vencen desde hoy hasta dentro de siete días inclusive (Lima) y órdenes pendientes de asignación. Cada aviso lleva a su ficha y desaparece al resolver la causa en la siguiente actualización. El servidor filtra por rol, módulo, organización, línea y cliente. El técnico sigue usando **Mis órdenes**.

## Comercial · 36-P-10

Revisar versiones y vencimientos por solicitud. Exigir escritura en Órdenes para aprobar desde el panel. Ver [perfiles y criterios de aceptación](COMERCIAL.md).

## 36-P-07 · Importación de órdenes desde Excel

1. En **Órdenes de trabajo → Importar Excel**, descargar la plantilla. Se requiere un administrador de la organización con edición de órdenes y lectura de cotizaciones y clientes.
2. Completar **Origen** con valores, una orden por fila. El número externo debe identificar una sola orden. Mantener la cotización aprobada, el RUC de 11 dígitos como texto, la moneda PEN o USD y el importe **total** de esa cotización. Límite de 200 filas y 2 MiB en formato XLSX.
3. Revisar el archivo antes de guardar. Separar las referencias ya registradas de las repetidas dentro del archivo. Si hay diferencias, contrastar los datos con la cotización y corregir la fuente. Una fila con un número de cotización inventado nunca crea una aprobación.
4. Confirmar únicamente si el conjunto de filas listas es correcto. El filtro sirve para revisar y la confirmación abarca todas las filas listas. Si cambian los datos entre ambas operaciones, repetir la revisión. Conservar los números internos, estados y asignaciones de las órdenes existentes. Para una aceptación histórica sin orden se exige además una solicitud convertida y se crea la orden pendiente de asignación.
5. Volver a revisar el mismo libro. Las referencias conciliadas deben quedar como ya registradas. Contrastar importadas, ya registradas, rechazadas y pendientes con el total del libro. Una carga real requiere un respaldo verificado y la conformidad de la persona responsable.

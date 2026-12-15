# Ninja Tech · Orden de trabajo

[Avance y pendientes por módulo](IMPLEMENTACION/00-BACKLOG-GLOBAL.md) · [Requisitos](PLANIFICACION/README.md) · [Entrega segura](FLUJOS/FLUJO-ENTREGA-SEGURA.md)

Entrega del 14 de diciembre de 2026. Punto de partida en [la entrega anterior](https://github.com/marksato13/ninjasec-platform/pull/416). Prioridad sugerida por impacto en el trabajo diario. El estado actual de cada cambio se consulta en su PR. Un borrador no acredita publicación.

## Inicio por perfil y líneas de negocio

Inicio por perfil [02-P-08](IMPLEMENTACION/02-MODULO-DASHBOARD.md) quedó integrado en `develop` mediante [#422](https://github.com/marksato13/ninjasec-platform/pull/422) con [CI posterior correcto](https://github.com/marksato13/ninjasec-platform/actions/runs/49313427996). Los [permisos y recorridos de Comercial](IMPLEMENTACION/COMERCIAL.md) se integraron mediante [#423](https://github.com/marksato13/ninjasec-platform/pull/423), con [CI posterior correcto](https://github.com/marksato13/ninjasec-platform/actions/runs/49324626174). Sigue la revisión de [topes y avisos](IMPLEMENTACION/36-MODULO-ORDENES-DE-TRABAJO.md) antes de integrar. La siguiente ampliación propuesta es [Cloud e Infra](PLANIFICACION/LINEAS-CLOUD-INFRA.md). Usar las líneas ya existentes y exigir permisos por línea antes de publicar sus vistas. Revisar después Auditoría y Automate, según la demanda real.

## 1. Verificar el recorrido de proyecto a entrega

| Trabajo | Prueba para aceptarlo |
| --- | --- |
| [Proyectos privados y avance](https://github.com/marksato13/ninjasec-platform/pull/410) | Convertir una idea una sola vez, validar el resumen para otro administrador, aislar entregas y comprobar el 24 % de Desarrollo con datos sintéticos. |
| [12-P-17 · Estado de GitHub](https://github.com/marksato13/ninjasec-platform/pull/411) | Etiquetar un issue abierto, comprobar «En curso» y cerrarlo. Solo el cierre suma al hito. |
| [20-P-05 · Umbrales de alertas](https://github.com/marksato13/ninjasec-platform/pull/412) | Mostrar los valores de la organización, validar el intervalo, guardar, recargar y permitir reintentar si falla la lectura. |
| [12-P-22 · Alianzas e Inbox](IMPLEMENTACION/12-MODULO-PROYECTOS.md) | Entrar desde la ficha, comprobar el destinatario y el modo de lectura. Verificar que solo el equipo autorizado tenga acceso al detalle. |

### Verificación conjunta del equipo y sus entregas

| Trabajo | Prueba para aceptarlo |
| --- | --- |
| [12-P-18 · GitHub del equipo](IMPLEMENTACION/12-MODULO-PROYECTOS.md) | Filtrar por responsable, repositorio, estado e hito. Si falta permiso de tareas, el Centro no consulta GitHub. |
| [22-P-06 · Tareas y evidencia](IMPLEMENTACION/22-MODULO-TAREAS-PORTAL.md) | Ir de una tarea a su ticket o hallazgo sin cruzar proyectos ni organizaciones. |
| [19-P-02 y 19-P-06 · Documentos](IMPLEMENTACION/19-MODULO-DOCUMENTOS.md) | Conservar versiones y distinguir documentos vigentes de los vencidos en el portal. |

[Pruebas conjuntas y preparación del despliegue](IMPLEMENTACION/33-PLATAFORMA-ENTREGA-Y-AUTOMATIZACION.md#pruebas-de-equipo-documentos-y-trazabilidad)

## 2. Hacer más predecible la operación

- **Equipo y permisos.** Completar caducidad de capacidades individuales (`37-P-09`), separar líneas en Clientes y resolver pendientes de Inicio (`34-P-02` a `34-P-05`).
- **Órdenes y costos.** Validar el libro definitivo contra la vista previa del importador en revisión (`36-P-07`). Documentar las filas conciliadas y las que requieren corrección antes de una carga real. El estimador `35-P-04` depende de tarifas autorizadas. El mantenimiento `35-P-07` requiere condiciones de servicio acordadas.
- **Seguimiento.** Priorizar avisos de vencimiento, aprobación en lote, notificaciones y trazabilidad de reportes. Evitar avisos duplicados y comprobar la respuesta ante errores de entrega. Consultar módulos 09, 15–18 y 21.
- **Configuración.** Completar alta y edición de productos (`20-P-03`). Decidir el tratamiento de registros globales (`20-P-10`) antes de cambiar el esquema.

## 3. Ampliar por fases

1. Completar los criterios abiertos de cumplimiento, riesgos y auditorías en 24–26. La primera entrega de arquitectura 27 requiere recuperar la vista además del modelo.
2. Partir de Topología 23, ya integrada. Para catálogo 29, completar el cruce con inventario. En integraciones 30, distinguir reputación ya integrada de normalización pendiente. Usar datos de prueba hasta verificar cada conexión.
3. Mantener `28-P3` y `30-P6` bloqueados por sus puertas de seguridad. El tablero no autoriza acciones sobre infraestructura de clientes.

## Controles antes de promover una versión

[Entrega y recuperación](IMPLEMENTACION/33-PLATAFORMA-ENTREGA-Y-AUTOMATIZACION.md) conserva pruebas y faltantes. Verificar el CI del cambio exacto, revisar acceso y datos por organización, comprobar la recuperación y solicitar autorización de fusión o publicación cuando corresponda. Una prueba local no sustituye la comprobación en el entorno de destino.

Las propuestas históricas por tandas, fechas académicas y estimaciones de agosto se retiraron de la planificación activa. [Consultar el corte anterior](https://github.com/marksato13/ninjasec-platform/blob/5ec0a0f998774c65513c969b4104c3bcd751c1af/DOCUMENTOS/ROADMAP.md).

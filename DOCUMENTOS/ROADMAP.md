# Ninja Tech · Orden de trabajo

[Avance y pendientes por módulo](IMPLEMENTACION/00-BACKLOG-GLOBAL.md) · [Requisitos](PLANIFICACION/README.md) · [Entrega segura](FLUJOS/FLUJO-ENTREGA-SEGURA.md)

**Corte del 16 de diciembre de 2026** · [develop en 982cc83](https://github.com/marksato13/py-00/commit/982cc83d0627b60730547bf786a9870b2b055783). El tablero registra **53 compromisos abiertos de 275**. Hay seis en operación y portal, 36 en los módulos por fases, seis en entrega y cinco en líneas de negocio y órdenes. Los borradores se revisan por separado. La publicación requiere evidencia propia.

## 1. Revisar los tres borradores

| Revisión propuesta | Qué comprobar antes de integrar | Qué queda abierto |
| --- | --- | --- |
| [#468 · Tareas de GitHub](https://github.com/marksato13/py-00/pull/468) | Repetir una tarea entre páginas y simular una lectura incompleta. Contar cada tarea una sola vez y conservar el último avance válido. | En [Proyectos](IMPLEMENTACION/12-MODULO-PROYECTOS.md) ya se protegen los recuentos inválidos en [#463](https://github.com/marksato13/py-00/pull/463) y se distingue un equipo no disponible de un proyecto sin asignación en [#464](https://github.com/marksato13/py-00/pull/464). Verificar ambos casos al revisar la paginación. |
| [#466 · Incidencias del Excel](https://github.com/marksato13/py-00/pull/466) | Probar con filas ficticias válidas, repetidas y rechazadas. Poder corregir cada fila sin exponer datos del cliente. | [36-P-07](IMPLEMENTACION/36-MODULO-ORDENES-DE-TRABAJO.md) sigue parcial. [#457](https://github.com/marksato13/py-00/pull/457) prueba conciliación y repetición. Falta cotejar el libro definitivo con la vista previa y autorizar la carga real. |
| [#467 · Tema por línea y alto contraste](https://github.com/marksato13/py-00/pull/467) | Cambiar de línea, recargar y comprobar el contraste. Verificar que un colaborador conserve el acceso a sus proyectos con una sola familia. | [34-P-03](IMPLEMENTACION/34-MODOS-NINJA-SEC-Y-NINJA-DEV.md) exige comprobar también el modo inicial del colaborador antes de cerrar el punto. |

## 2. Resolver las decisiones que condicionan el trabajo

| Decisión | Próximo paso |
| --- | --- |
| Representante del piloto | Confirmar con el cliente a quién se designa. [12-P-10](IMPLEMENTACION/12-MODULO-PROYECTOS.md) acredita que [#321](https://github.com/marksato13/py-00/pull/321) resolvió el control por etapa de [#317](https://github.com/marksato13/py-00/issues/317). El piloto requiere esa designación. |
| Avisos por correo | [#465](https://github.com/marksato13/py-00/pull/465) permite preparar y copiar un resumen manual por línea. Para [18-P-06](IMPLEMENTACION/18-MODULO-ALERTAS.md) y [15-P-04](IMPLEMENTACION/15-MODULO-POSTULACIONES.md), definir por separado los destinatarios y cuándo se autoriza el envío. Probar reintentos sin duplicados con datos ficticios. |
| Indicadores de Inicio | Para [34-P-04](IMPLEMENTACION/34-MODOS-NINJA-SEC-Y-NINJA-DEV.md), acordar qué se cuenta como vulnerabilidad y hasta cuándo es vigente. Luego cotejar el total con el detalle por cliente. Evaluar [Cloud e Infra](PLANIFICACION/LINEAS-CLOUD-INFRA.md) con las líneas existentes y permisos por línea. |
| Costos y servicio | [35-P-04 y 35-P-07](IMPLEMENTACION/35-NINJA-DEV-OPERACION-Y-CLIENTES.md) requieren tarifas aprobadas para estimar costos y planes que definan horas, incidencias, cambios, tiempos de respuesta y excedentes para ofrecer mantenimiento. |
| Compatibilidad y auditoría | Acordar el tratamiento del [rol técnico](IMPLEMENTACION/10-MODULO-COLABORADORES.md) y los [catálogos globales](IMPLEMENTACION/20-MODULO-CONFIGURACION.md) antes de modificar contratos o datos. Definir el alcance del registro de IP y navegador y la verificación del sello de integridad en [16-P-06 y 16-P-05](IMPLEMENTACION/16-MODULO-AUDITORIA.md). |

## 3. Completar las primeras fases

1. Habilitar la consulta y edición de controles en [24-P1](IMPLEMENTACION/24-MODULO-CUMPLIMIENTO-SGSI.md), el umbral de riesgo por cliente en [25-P1](IMPLEMENTACION/25-MODULO-RIESGOS.md) y la lista y alta de encargos en [26-P1](IMPLEMENTACION/26-MODULO-AUDITORIAS-COBIT.md). Para [27-P1](IMPLEMENTACION/27-MODULO-ARQUITECTURA-EMPRESARIAL.md), recuperar la lista de modelos y su vista por capa.
2. Aprovechar [Topología](IMPLEMENTACION/23-MODULO-TOPOLOGIA.md) para el cruce con inventario de [29-P3](IMPLEMENTACION/29-MODULO-CATALOGO-EQUIPOS.md). En [Integraciones](IMPLEMENTACION/30-MODULO-INTEGRACIONES-OPENSOURCE.md) completar el esquema común con datos simulados antes de normalizar y correlacionar eventos. La reputación ya está integrada.
3. Mantener [28-P3](IMPLEMENTACION/28-MODULO-NETDOCTOR.md) y `30-P6` bloqueados por sus puertas de seguridad. El tablero no autoriza acciones sobre infraestructura de clientes.

## Controles antes de promover una versión

Seguir el [orden de entrega](PLANIFICACION/33-PLATAFORMA-ENTREGA-Y-AUTOMATIZACION.md). Primero acreditar un PR de npm de Dependabot (`33-P-05`) y ensayar la reversión de la misma versión en staging (`33-P-06`). Conservar la evidencia de restauración de `33-P-08`. Verificar las protecciones de producción (`33-P-07`) y las alertas ante fallos (`33-P-09`) antes de promover. Los pilotos de agentes (`33-P-10` y `33-P-11`) vienen después.

Comprobar el CI del cambio exacto, el acceso y los datos por organización, las copias y la recuperación en el entorno de destino. La fusión y la publicación requieren autorización humana. [Verificación y evidencia](IMPLEMENTACION/33-PLATAFORMA-ENTREGA-Y-AUTOMATIZACION.md).

## Historial del 14 de diciembre

[Orden de trabajo anterior](https://github.com/marksato13/py-00/blob/982cc83d0627b60730547bf786a9870b2b055783/DOCUMENTOS/ROADMAP.md) · [Entrega de referencia](https://github.com/marksato13/py-00/pull/416). Estos casos se conservan para regresión.

- ~~Revisar topes y avisos antes de integrar~~. [36-P-08](IMPLEMENTACION/36-MODULO-ORDENES-DE-TRABAJO.md) se integró en [#424](https://github.com/marksato13/py-00/pull/424), después de [Inicio por perfil](IMPLEMENTACION/02-MODULO-DASHBOARD.md) y [Comercial](IMPLEMENTACION/COMERCIAL.md).
- ~~Completar el alta y edición de productos, los filtros y la caducidad de permisos~~. Constan cerrados [20-P-03](IMPLEMENTACION/20-MODULO-CONFIGURACION.md), [34-P-02 y 34-P-05](IMPLEMENTACION/34-MODOS-NINJA-SEC-Y-NINJA-DEV.md) y [37-P-09](IMPLEMENTACION/37-ACCESOS-GRANULARES.md).
- ~~Completar aprobación en lote, trazabilidad de reportes y avisos de vencimiento~~. Ver [17-P-03](IMPLEMENTACION/17-MODULO-APROBACIONES.md), [09-P-05](IMPLEMENTACION/09-MODULO-REPORTES.md) y [Alertas](IMPLEMENTACION/18-MODULO-ALERTAS.md).

### Del proyecto a la entrega

| Trabajo | Prueba para aceptarlo |
| --- | --- |
| [Proyectos privados y avance](https://github.com/marksato13/py-00/pull/410) | Convertir una idea una sola vez, validar el resumen para otro administrador, aislar entregas y comprobar el 24 % de Desarrollo con datos sintéticos. |
| [12-P-17 · Estado de GitHub](https://github.com/marksato13/py-00/pull/411) | Etiquetar un issue abierto, comprobar «En curso» y cerrarlo. Solo el cierre suma al hito. |
| [20-P-05 · Umbrales de alertas](https://github.com/marksato13/py-00/pull/412) | Mostrar los valores de la organización, validar el intervalo, guardar, recargar y permitir reintentar si falla la lectura. |
| [12-P-22 · Alianzas e Inbox](IMPLEMENTACION/12-MODULO-PROYECTOS.md) | Entrar desde la ficha, comprobar el destinatario y el modo de lectura. Verificar que solo el equipo autorizado tenga acceso al detalle. |

### Equipo y entregas

| Trabajo | Prueba para aceptarlo |
| --- | --- |
| [12-P-18 · GitHub del equipo](IMPLEMENTACION/12-MODULO-PROYECTOS.md) | Filtrar por responsable, repositorio, estado e hito. Si falta permiso de tareas, el Centro no consulta GitHub. |
| [22-P-06 · Tareas y evidencia](IMPLEMENTACION/22-MODULO-TAREAS-PORTAL.md) | Ir de una tarea a su ticket o hallazgo sin cruzar proyectos ni organizaciones. |
| [19-P-02 y 19-P-06 · Documentos](IMPLEMENTACION/19-MODULO-DOCUMENTOS.md) | Conservar versiones y distinguir documentos vigentes de los vencidos en el portal. |

[Pruebas conjuntas y preparación del despliegue](IMPLEMENTACION/33-PLATAFORMA-ENTREGA-Y-AUTOMATIZACION.md#pruebas-de-equipo-documentos-y-trazabilidad)

Las propuestas históricas por tandas, fechas académicas y estimaciones de agosto se retiraron de la planificación activa. [Consultar el corte anterior](https://github.com/marksato13/py-00/blob/5ec0a0f998774c65513c969b4104c3bcd751c1af/DOCUMENTOS/ROADMAP.md).

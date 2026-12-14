# Módulo 02 · Inicio de Ninja Tech

## 02-P-08 · Un inicio por perfil

El primer dato debe responder qué requiere atención dentro del acceso de la persona. La identidad y los permisos los devuelve el servidor. Elegir una vista, modo o URL jamás amplía ese acceso.

| Perfil | Destino y decisión | Indicador para la meta personal |
| --- | --- | --- |
| Super Admin | `/dashboard`. Dirección abre el embudo, gráficos y actividad de la organización. También puede abrir Comercial, Operaciones, Dev o Sec. | Máximo de tickets abiertos de prioridad alta o crítica. |
| Admin | `/dashboard`. Con ambas familias, Operaciones tiene prioridad. Con una, se prioriza su vista técnica cuando está disponible. Se excluyen Dirección y la actividad global. | Máximo de proyectos abiertos con fecha final anterior a hoy, en hora de Lima. |
| Carnalito | `/dashboard`. Mi trabajo agrupa las tareas, órdenes y tickets asignados a esa persona. | Máximo de tareas internas pendientes o en curso. |
| Cliente | `/portal`. Su cuenta, los proyectos visibles, tickets y entregables publicados. | Máximo de documentos de cliente vigentes, habilitados y sin decisión. |
| Aliado | `/portal/projects`. Proyectos con asignación vigente y entregas propias o compartidas. Las liquidaciones quedan fuera del resumen. | Mínimo de proyectos con una entrega propia. Una entrega compartida por otra persona no suma al objetivo. |

La vista Comercial limita los leads y solicitudes nuevos, Dev los tickets sin responsable y Sec los riesgos altos o críticos abiertos. Para cada vista se exige acceso a las fuentes del indicador. Si una consulta falla se informa la falta de lectura. Solo un valor medido puede cumplir una meta, incluido el cero.

### Cómo verificarlo

1. Entrar con los cinco perfiles y con dos administradores de línea única. Comprobar en la navegación y en la red que el cliente y el aliado no monten el panel interno. Un administrador sin una fuente conserva las otras que le corresponden.
2. Definir, modificar, recargar y quitar una meta. Es un umbral personal, por organización, persona, rol, vista y modo. No es una meta contractual de la empresa. El servidor rechaza cambios de identidad en el cuerpo de la solicitud y vuelve a validar los permisos en cada lectura y escritura.
3. Comparar Clientes activos con el total de cartera. Conservan su estado propio. Para los indicadores de proyectos se incluyen planificación, activos y pausados. Para tickets abiertos se incluyen abiertos, en curso y pendientes. Los tres enlaces abren el listado con el filtro del indicador.
4. Confirmar que semanas y días de reporte corresponden a Lima, incluidos los límites de domingo a lunes. Una fuente deshabilitada impide exportar el consolidado que la requiere.
5. Revisar [los modos y sus límites](34-MODOS-NINJA-SEC-Y-NINJA-DEV.md), [el plan de líneas](LINEAS-CLOUD-INFRA.md) y [la evidencia de pruebas](../IMPLEMENTACION/02-MODULO-DASHBOARD.md). La campana se trata en [Alertas](18-MODULO-ALERTAS.md).

## 02-P-09 · Menú del equipo por tarea

La misma ruta conserva sus permisos aunque cambie de grupo. El menú debe ayudar a encontrar el próximo paso y distinguir el trabajo propio de la gestión del equipo.

| Grupo | Destinos y criterio |
| --- | --- |
| Inicio | Resumen para administración y Mi trabajo para el carnalito. Mis tareas si está habilitado y Mis órdenes solo para el carnalito. |
| Comercial | Cartera agrupa Posibles clientes y Clientes. Catálogo reúne Soluciones y Servicios. Solicitudes y cotizaciones tiene acceso directo. |
| Proyectos y trabajo | Ideas de proyecto, Proyectos, Órdenes de trabajo de administración, Agenda de trabajo con las ventanas existentes y Tickets. |
| Ninja Dev y Ninja Sec | Herramientas de la línea autorizada. Revisiones pertenece a Sec. El modo solo filtra lo que ya está permitido. |
| Equipo y Control | Formación, carnalitos, usuarios y postulaciones según el rol. Reportes y Configuración para administración con acceso. Auditoría solo para el super admin. |

### Criterios de navegación

1. Ocultar grupos vacíos. Con un solo acceso a Clientes, el usuario debe llegar a Clientes sin recibir el enlace a Posibles clientes. Aplicar el mismo criterio a Soluciones y Servicios.
2. Comprobar en los cinco perfiles la visibilidad, los módulos bloqueados, las cápsulas apagadas y los cambios de línea. Cliente y aliado se mantienen en el portal.
3. Al entrar a un detalle, destacar un único destino. La cotización pertenece a Solicitudes y cotizaciones. Una orden se reconoce en Mis órdenes o en Órdenes de trabajo según el perfil.
4. Conservar los nombres accesibles al contraer la barra. En la configuración cada grupo debe aparecer una sola vez, incluso si llegan opciones intercaladas.
5. Mantener las rutas, los códigos de módulo y las audiencias. La clasificación de todas las opciones desde el servidor sigue en [34-P-02](../IMPLEMENTACION/34-MODOS-NINJA-SEC-Y-NINJA-DEV.md).

## Diseño anterior del tablero

Los indicadores, filtros y acciones que siguen corresponden a la versión de mayo de 2026. El rediseño de #34 y #43 sustituyó las cinco pestañas y los filtros globales. Ver [evidencia del inicio actual](../IMPLEMENTACION/02-MODULO-DASHBOARD.md).

El dashboard es la pantalla de mando operativo. Agrega información crítica de todos los módulos en tiempo real.

### Barra de alertas
- Muestra el total de alertas críticas activas
- Se activa el pulso rojo (`pulse-critical`) cuando hay alertas críticas
- Contenido: licencias vencidas + tickets sin resolver críticos + hallazgos de revisiones

### 4 KPI Cards (métricas principales)
| KPI | Fuente de datos |
|-----|----------------|
| Revisiones ejecutadas (%) | Módulo Revisiones — closed / total |
| Hallazgos críticos abiertos | Módulo Revisiones — findings abiertos de severidad critical |
| Tickets abiertos | Módulo Tickets — status = open o in_progress |
| Activos monitoreados | Módulo Dispositivos — total de devices activos |

### Accesos rápidos
Atajos a los 4 módulos más usados: Revisiones, Tickets, Clientes, Inventario.

### Actividad reciente
Últimas 5 acciones registradas en el log de auditoría: creaciones, actualizaciones, eliminaciones de cualquier módulo.

### Panel de alertas detallado
Lista expandida de todas las alertas activas con:
- Severidad (crítica / warning)
- Mensaje descriptivo
- Tipo de alerta (integration / support_ticket / review)
- Fecha de generación

---

### Interacción con roles en el diseño anterior

| Acción | super_admin | admin |
|--------|:-----------:|:-----:|
| Ver dashboard completo | ✅ | ✅ |
| Filtrar por cliente | ✅ | ✅ |
| Refrescar alertas manualmente | ✅ | ✅ |
| Ver actividad reciente (audit) | ✅ | ✅ |

---

### Filtro por cliente en el diseño anterior

El dropdown "Todos los clientes" permite aislar las métricas de un cliente específico.  
Al seleccionar un cliente, los KPIs se recalculan mostrando solo sus datos.

---

## Consultas vigentes

- La actividad reciente se consulta en `GET /api/v1/audit-logs/?limit=8`.
- La campana recibe las alertas por `/api/v1/alerts/ws` y usa `GET /api/v1/alerts/active` cada 60 segundos como respaldo.

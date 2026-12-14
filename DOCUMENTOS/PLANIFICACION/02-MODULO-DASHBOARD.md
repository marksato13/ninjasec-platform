# Módulo: Dashboard Principal

**Ruta:** `/dashboard`
**Acceso:** `super_admin`, `admin`

---

## Inicio operativo vigente

El inicio muestra solicitudes, posibles clientes, clientes activos, proyectos en curso y tickets abiertos. Cada bloque usa datos reales y distingue carga, error y ausencia de resultados. La bandeja de atención reúne solicitudes nuevas, contactos y tickets sin asignar. El panel de actividad consulta los ocho eventos más recientes.

La vista por línea sigue los [modos de trabajo](34-MODOS-NINJA-SEC-Y-NINJA-DEV.md). Ninja Sec muestra revisiones y riesgos. Ninja Dev muestra proyectos por estado, próximas entregas y tickets. La bandeja del inicio incorpora alertas cuando está activa la cápsula `telemetria`. La campana de la barra superior tiene su propio canal, descrito en [Alertas](18-MODULO-ALERTAS.md).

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

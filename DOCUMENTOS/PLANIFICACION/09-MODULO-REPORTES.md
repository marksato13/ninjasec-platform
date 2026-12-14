# Módulo: Reportes

**Ruta:** `/dashboard/reports`
**Acceso:** `super_admin`, `admin`

---

## ¿Qué es?

Centro visual de generación y descarga de reportes. Agrupa todos los tipos de reportes disponibles en el sistema, con filtros por cliente y rango de fechas.

---

## Tipos de reporte

| Tipo | Formato | Descripción |
|------|---------|-------------|
| Reporte de Seguridad | PDF | Hallazgos de revisiones, vulnerabilidades y recomendaciones |
| Inventario de Activos | XLSX | Lista completa de dispositivos por cliente |
| Tickets de Soporte | XLSX | Historial de tickets con tiempos de respuesta |
| Reporte Ejecutivo | PDF | Resumen gerencial del estado de seguridad |
| Pipeline Comercial | XLSX | Leads y estado del CRM |
| Consolidado Cliente | PDF | Reporte 360° de un cliente específico |

---

## Funcionalidades

### Filtros globales
- Por cliente (dropdown)
- Por rango de fechas (desde / hasta)

### Cards de reporte
Cada reporte se muestra como una card con:
- Icono representativo con gradiente de color
- Título y descripción del contenido
- Preview de métricas relevantes (fecha del último reporte, conteo de registros)
- Botón PDF → descarga directa del PDF
- Botón XLSX → descarga directa de la hoja de cálculo
- Indicador de carga (spinner) durante la generación

### Gráfico de hallazgos
Barras horizontales CSS mostrando la distribución de hallazgos por severidad (critical, high, medium, low, info). Sin librería externa — CSS puro.

---

## Acciones disponibles

| Acción | super_admin | admin |
|--------|:-----------:|:-----:|
| Ver todos los reportes | ✅ | ✅ |
| Descargar PDF | ✅ | ✅ |
| Descargar XLSX | ✅ | ✅ |
| Filtrar por cliente | ✅ | ✅ |

---

## Proceso de generación

1. Usuario selecciona filtros (cliente, fechas)
2. Hace clic en el botón de formato deseado (PDF / XLSX)
3. El frontend llama al endpoint correspondiente del backend
4. El backend genera el archivo en memoria y lo devuelve como blob
5. El browser dispara la descarga automáticamente

---

## Datos técnicos

- La revisión individual se descarga en `GET /api/v1/security-reviews/{review_id}/pdf`.
- Las hojas de cálculo se descargan con `GET` en `/api/v1/devices/export-xlsx`, `/api/v1/support-tickets/export-xlsx`, `/api/v1/security-reviews/export-xlsx` y `/api/v1/leads/export-xlsx`.
- El consolidado usa `GET /api/v1/reports/consolidated-pdf` o `GET /api/v1/reports/consolidated-xlsx` con el cliente seleccionado.
- `GET /api/v1/reports/last-exports` obtiene las últimas fechas desde auditoría. El historial individual de cada ejecución figura como parcial en [09-P-05](../IMPLEMENTACION/09-MODULO-REPORTES.md).

# Módulo: Reportes

**Ruta:** `/dashboard/reports`
**Acceso:** `super_admin`, `admin`

---

## ¿Qué es?

Centro visual de generación y descarga de reportes. Agrupa todos los tipos de reportes disponibles en el sistema, con filtros por cliente y rango de fechas.

---

## Seis tarjetas y siete descargas

| Tarjeta | Formato | Alcance |
|---|---|---|
| Consolidado | PDF o Excel | Un cliente, sus revisiones y tickets del periodo y el inventario actual |
| Inventario | Excel | Activos actuales, opcionalmente por cliente |
| Tickets | Excel | Casos del periodo |
| Revisiones | Excel | Revisiones del periodo |
| Revisión individual | PDF | La revisión seleccionada y sus hallazgos |
| Oportunidades | Excel | Prospección del periodo, independiente del filtro de cliente |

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

## Permisos y criterios de aceptación de 09-P-05

- El superadministrador ve las últimas generaciones de su organización. Un administrador ve las propias en sus líneas y módulos habilitados. El historial de cada tipo se oculta cuando la persona pierde acceso a su fuente.
- El consolidado requiere Clientes, Inventario, Integraciones, Revisiones y Tickets. Para generarlo se requiere además `reports.export` y un cliente seleccionado.
- En las demás tarjetas se puede consultar el tipo autorizado sin exigir acceso a todos los demás módulos. El selector de clientes requiere acceso a Clientes.
- Una generación terminada en el servidor registra fecha, formato y una ejecución. Los dos formatos del consolidado actualizan la misma tarjeta. Una solicitud denegada o una generación fallida no actualizan la fecha.
- Al recargar, cambiar de cliente o cambiar de perfil se vuelven a consultar las fechas pertinentes. La fecha corresponde a la última generación para ese alcance, independientemente del rango del contenido. El navegador la presenta en hora de Lima.
- Los reportes manuales conservan su listado. Las definiciones de descargas automáticas son internas.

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
- `GET /api/v1/reports/last-exports` admite `client_id` opcional. Devuelve seis fechas en UTC o `null`. Ver [pruebas de 09-P-05](../IMPLEMENTACION/09-MODULO-REPORTES.md).

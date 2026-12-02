# 37 - Accesos por persona y por línea · implementación

Requisitos: [contrato 37-P](../PLANIFICACION/37-ACCESOS-GRANULARES.md). Uso: [guía para el super_admin](../GUIAS/accesos-por-persona-y-linea.md).

## Pendientes

| Pendiente | Qué | Prioridad | Carril | Estado |
| --- | --- | --- | --- | --- |
| 37-P-01 | Aplicar los niveles por módulo (`none`, `read`, `write`) en el backend a todas las rutas del módulo | 🔴 Alta | T4 | Abierto |
| 37-P-02 | Aplicar políticas por línea (`read` o `none`); si la persona pertenece a varias líneas, gana la más generosa | 🔴 Alta | T4 | Abierto |
| 37-P-03 | Incorporar permisos finos, empezando por `training.instructor` (Instructor de rutas) | 🔴 Alta | T4 | Abierto |
| 37-P-04 | Incorporar `GET /module-access/me` y mostrar el aviso de solo lectura en la interfaz | 🟡 Media | — | Abierto |
| 37-P-05 | Crear la pantalla «Accesos» con las pestañas «Por persona», «Por línea» y «Quién ve qué» | 🟡 Media | — | Abierto |
| 37-P-06 | Auditar cada cambio de acceso (`user.access_updated`, `line.access_updated`) | 🔴 Alta | T4 | Abierto |
| 37-P-07 | Añadir permisos finos para validar certificaciones, exportar reportes y ver importes de proyectos | 🟢 Baja | — | Abierto |
| 37-P-08 | Añadir plantillas para aplicar de golpe los accesos de «Instructor», «Comercial» o «Auditor junior» | 🟢 Baja | — | Abierto |
| 37-P-09 | Permitir que un ajuste personal caduque en una fecha de fin | 🟢 Baja | — | Abierto |

Tacha cada pendiente solo cuando haya evidencia verificable y anótala junto al cierre.

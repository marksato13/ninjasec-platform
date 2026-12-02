# 37 - Accesos por persona y por línea · implementación

Requisitos: [contrato 37-P](../PLANIFICACION/37-ACCESOS-GRANULARES.md). Uso: [guía para el super_admin](../GUIAS/accesos-por-persona-y-linea.md).

## Pendientes

| Pendiente | Qué | Prioridad | Carril | Estado |
| --- | --- | --- | --- | --- |
| ~~37-P-01~~ | ~~Aplicar los niveles por módulo (`none`, `read`, `write`) en el backend a todas las rutas del módulo~~ | 🔴 Alta | T4 | ✅ `app/common/accesos.py` y `modulos_persona.exigir`; `test_solo_lectura_deja_leer_y_no_escribir`, `test_sin_acceso_cierra_tambien_la_lectura` |
| ~~37-P-02~~ | ~~Aplicar políticas por línea (`read` o `none`); si la persona pertenece a varias líneas, gana la más generosa~~ | 🔴 Alta | T4 | ✅ tabla `line_module_policies`, `PUT /module-access/lines/{id}`; `test_politica_de_linea_y_ajuste_personal`, `test_sin_acceso_de_linea_cierra_lo_de_otra_familia`, `test_la_linea_limita_lo_que_el_rol_abre_por_su_cuenta` |
| ~~37-P-03~~ | ~~Incorporar permisos finos, empezando por `training.instructor` (Instructor de rutas)~~ | 🔴 Alta | T4 | ✅ `app/core/capacidades.py`, `require_capacidad` en `/study`; `test_instructor_de_rutas`, `test_el_cliente_nunca_es_instructor` |
| ~~37-P-04~~ | ~~Incorporar `GET /module-access/me` y mostrar el aviso de solo lectura en la interfaz~~ | 🟡 Media | — | ✅ `test_mi_acceso`; `use-mi-acceso.ts` y `aviso-solo-lectura.tsx` (Hana) |
| ~~37-P-05~~ | ~~Crear la pantalla «Accesos» con las pestañas «Por persona», «Por línea» y «Quién ve qué»~~ | 🟡 Media | — | ✅ `settings/accesos/page.tsx` (Ren); probada con datos sintéticos, falta probarla contra el backend real |
| ~~37-P-06~~ | ~~Auditar cada cambio de acceso (`user.access_updated`, `line.access_updated`)~~ | 🔴 Alta | T4 | ✅ `test_cada_cambio_queda_en_auditoria`; la ruta antigua guarda el nivel anterior en `levels` |
| 37-P-07 | Añadir permisos finos para validar certificaciones, exportar reportes y ver importes de proyectos | 🟢 Baja | — | Abierto |
| 37-P-08 | Añadir plantillas para aplicar de golpe los accesos de «Instructor», «Comercial» o «Auditor junior» | 🟢 Baja | — | Abierto |
| 37-P-09 | Permitir que un ajuste personal caduque en una fecha de fin | 🟢 Baja | — | Abierto |

Tacha cada pendiente solo cuando haya evidencia verificable y anótala junto al cierre.

## Evidencia de verificación (2026-12-02)

| Puerta | Estado | Salida |
| --- | --- | --- |
| `pytest tests/test_accesos_niveles.py tests/test_modulos_por_persona.py tests/test_empezar_de_cero.py` | ✅ Pasó | `83 passed in 123.31s` |
| Batería completa de backend | ✅ Pasó lo que depende del cambio | `4 failed, 1434 passed, 1 skipped`. Los 4 fallos (`test_rate_limit_redis` ×3 y `test_capsulas::test_el_contrato_exportado…`) fallan igual en `develop` sin este cambio: dependen de Redis y del contrato exportado, que no hay en local |
| `tsc --noEmit` y eslint del frontend tocado | ✅ Pasó | rc=0, sin salida |
| Revisión de seguridad (Kaito, Codex, solo lectura) | ✅ 8 hallazgos, todos corregidos con prueba | recomendaciones con `refresh` exigen `write`; `none` de línea sobre otra familia y sobre rutas abiertas por el rol; sesión opcional sin degradar a anónima; pedido propio; caché por petición; borrado de usuario; auditoría de la ruta antigua |
| Pantalla contra el backend real en el navegador | ⏭️ No se ejecutó | Se probó con datos sintéticos; queda para el entorno de pruebas tras la fusión |
| Migración `20261220_01` sobre una base con datos | ⏭️ No se ejecutó en local | Las pruebas crean el esquema desde los modelos; la migración corre en el CI y al desplegar, con respaldo previo |

Pruebas locales con FastAPI 0.165.0 fijado: `PYTHONPATH="<deps-fastapi165>;." python -m pytest`.
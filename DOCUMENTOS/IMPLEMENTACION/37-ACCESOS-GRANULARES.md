# 37 - Accesos por persona y por línea · implementación

Requisitos: [contrato 37-P](../PLANIFICACION/37-ACCESOS-GRANULARES.md). Uso: [guía para el super_admin](../GUIAS/accesos-por-persona-y-linea.md).

## Trabajo restante

Revisión documental de `develop` en `5ec0a0f`, 2026-12-14 (33-P-12). Ocho entregas previas. La novena se completa en esta rama y queda pendiente de integración.

| Pendiente | Estado | Alcance |
|---|---|---|
| ~~37-P-09~~ | ✅ Cubierto | [Ajustes de módulo](https://github.com/marksato13/ninjasec-platform/pull/341) y [caducidad de permisos individuales](../../PY-MK/backend/tests/test_permission_expirations.py). |

## Entregas integradas

Los puntos 01 a 06 corresponden a #298 y a la evidencia de interfaz de #302. Las pruebas locales de #341 y #344 se detallan al final. La revisión documental no acredita una prueba en producción.

| Pendiente | Qué | Prioridad | Carril | Estado |
| --- | --- | --- | --- | --- |
| ~~37-P-01~~ | ~~Aplicar los niveles por módulo (`none`, `read`, `write`) en el backend a todas las rutas del módulo~~ | 🔴 Alta | T4 | ✅ `app/common/accesos.py` y `modulos_persona.exigir`; `test_solo_lectura_deja_leer_y_no_escribir`, `test_sin_acceso_cierra_tambien_la_lectura` |
| ~~37-P-02~~ | ~~Aplicar políticas por línea (`read` o `none`); si la persona pertenece a varias líneas, gana la más generosa~~ | 🔴 Alta | T4 | ✅ tabla `line_module_policies`, `PUT /module-access/lines/{id}`; `test_politica_de_linea_y_ajuste_personal`, `test_sin_acceso_de_linea_cierra_lo_de_otra_familia`, `test_la_linea_limita_lo_que_el_rol_abre_por_su_cuenta` |
| ~~37-P-03~~ | ~~Incorporar permisos finos, empezando por `training.instructor` (Instructor de rutas)~~ | 🔴 Alta | T4 | ✅ `app/core/capacidades.py`, `require_capacidad` en `/study`; `test_instructor_de_rutas`, `test_el_cliente_nunca_es_instructor` |
| ~~37-P-04~~ | ~~Incorporar `GET /module-access/me` y mostrar el aviso de solo lectura en la interfaz~~ | 🟡 Media | — | ✅ `test_mi_acceso`; `use-mi-acceso.ts` y `aviso-solo-lectura.tsx` (Hana) |
| ~~37-P-05~~ | ~~Crear la pantalla «Accesos» con las pestañas «Por persona», «Por línea» y «Quién ve qué»~~ | 🟡 Media | — | ✅ `settings/accesos/page.tsx` (Ren). La prueba inicial usó datos sintéticos. Las pruebas posteriores con FastAPI local cubrieron la fecha de fin y las plantillas |
| ~~37-P-06~~ | ~~Auditar cada cambio de acceso (`user.access_updated`, `line.access_updated`)~~ | 🔴 Alta | T4 | ✅ `test_cada_cambio_queda_en_auditoria`; la ruta antigua guarda el nivel anterior en `levels` |
| ~~37-P-07~~ | ~~Validar certificaciones, exportar reportes y ver importes de proyectos~~ | 🟢 Baja | — | ✅ [#340](https://github.com/marksato13/ninjasec-platform/pull/340). Pruebas de [exportación y certificaciones](../../PY-MK/backend/tests/test_accesos_niveles.py#L248) y de [visibilidad del importe](../../PY-MK/backend/tests/test_editar_y_relacionar_proyectos.py#L236). |
| ~~37-P-08~~ | ~~Plantillas de Instructor, Comercial y Auditor junior~~ | 🟢 Baja | — | ✅ [#344](https://github.com/marksato13/ninjasec-platform/pull/344). [Vista previa y confirmación](../../PY-MK/frontend/src/app/%28admin%29/dashboard/settings/accesos/page.tsx#L256) y [pruebas de aplicación](../../PY-MK/backend/tests/test_accesos_niveles.py#L319). |

## Evidencia histórica de verificación (2026-12-02)

| Puerta | Estado | Salida |
| --- | --- | --- |
| `pytest tests/test_accesos_niveles.py tests/test_modulos_por_persona.py tests/test_empezar_de_cero.py` | ✅ Pasó | `83 passed in 123.31s` |
| Batería completa de backend | ✅ Pasó lo que depende del cambio | `4 failed, 1434 passed, 1 skipped`. Los 4 fallos (`test_rate_limit_redis` ×3 y `test_capsulas::test_el_contrato_exportado…`) fallan igual en `develop` sin este cambio: dependen de Redis y del contrato exportado, que no hay en local |
| `tsc --noEmit` y eslint del frontend tocado | ✅ Pasó | rc=0, sin salida |
| Revisión de seguridad (Kaito, Codex, solo lectura) | ✅ 8 hallazgos, todos corregidos con prueba | recomendaciones con `refresh` exigen `write`; `none` de línea sobre otra familia y sobre rutas abiertas por el rol; sesión opcional sin degradar a anónima; pedido propio; caché por petición; borrado de usuario; auditoría de la ruta antigua |
| Pantalla contra el backend real en el navegador | ⏭️ No se ejecutó | Se probó con datos sintéticos; queda para el entorno de pruebas tras la fusión |
| Migración `20261220_01` sobre una base con datos | ⏭️ No se ejecutó en local | Las pruebas crean el esquema desde los modelos; la migración corre en el CI y al desplegar, con respaldo previo |

Pruebas locales con FastAPI 0.165.0 fijado: `PYTHONPATH="<deps-fastapi165>;." python -m pytest`.

## Evidencia inicial de la interfaz (Hana y Ren)

### Frontend: aviso y capacidad de instructor

- [x] Consultar el acceso efectivo con React Query, resolver rutas por el prefijo de menú más específico y omitir el aviso si la consulta falla. Evidencia: `use-mi-acceso.ts`, `aviso-solo-lectura.tsx` y el layout del panel.
- [x] Mostrar las funciones de instructor en Rutas de estudio por rol administrativo o por `training.instructor`. Las pestañas de certificaciones, skills y niveles conservan sus permisos. Evidencia: `rutas-estudio.tsx`.
- [x] Verificación estática desde `PY-MK/frontend`: `node node_modules/typescript/bin/tsc --noEmit -p .` y ESLint de los cuatro archivos TypeScript modificados con `--max-warnings=0`, ambos con salida 0.
- [ ] Verificación integrada con `/module-access/me`: el backend llegó en #298 y está desplegado (#300); falta la prueba en producción.

### 37-P · Pantalla Accesos


- ✅ Vista **Por persona** con búsqueda, niveles por módulo, origen efectivo, techo del rol y permisos finos.
- ✅ Vista **Por línea** con límites por módulo y **Quién ve qué** con el nivel o permiso de cada persona y su motivo.
- ✅ Guard de super admin y enlaces desde Configuración y el panel de módulos de Líneas.
- ✅ Guardado inmediato, conservación del valor confirmado ante errores e invalidación de la matriz.

### Verificación del frontend

| Puerta | Estado | Evidencia |
| --- | --- | --- |
| TypeScript | ✅ Pasó | `node node_modules/typescript/bin/tsc --noEmit -p .` terminó con código `0` y salida vacía. |
| ESLint de los archivos modificados | ✅ Pasó | `node node_modules/eslint/bin/eslint.js --max-warnings=0` sobre las páginas Accesos y Configuración y el componente de módulos terminó con código `0` y salida vacía. |
| Navegador con matriz sintética local | ✅ Pasó | `8 comprobaciones aprobadas`. Se observaron una alerta ante el fallo, los ajustes y restablecimientos enviados, cinco guardados seguidos de una recarga y los estados y motivos en la consulta de instructor. Se comprobó también el guard, la búsqueda, el orden en móvil y el foco de las pestañas. |
| Integración con el backend | ⏭️ No se ejecutó | El endpoint de matriz está en desarrollo. |
| Build, npm audit, Gitleaks, Semgrep y Trivy | ⏭️ No se ejecutaron | Las puertas locales del encargo fueron TypeScript, ESLint y una prueba con datos sintéticos. |

## 37-P-07 · Permisos finos integrados en #340

La capacidad `reports.export` controla PDF y XLSX consolidados. El valor por rol conserva las descargas del admin y el superadministrador puede deshabilitarlas por persona. La capacidad training.verify_certifications permite a un admin autorizado validar certificaciones de carnalitos de su organización con escritura en Formación. projects.view_budget controla el acceso a budget_label. El admin lo conserva por rol y la concesión a un carnalito solo opera en proyectos a los que ya tiene acceso.

- Pasó en SQLite local: `21 passed, 6 warnings in 5.26s` (`test_accesos_niveles.py` y `test_regression_users_reports_permissions.py`).

- Pasó backend: 64 passed, 8 warnings in 22.94s.

## 37-P-09 · Caducidad de ajustes por módulo en #341

El API de niveles admite `module_expirations` como objeto de código de módulo a fecha ISO o `null`. La fecha es inclusiva en hora de Lima (UTC−05:00). A partir de la medianoche siguiente vuelve a regir la política actual de rol y líneas. Omitir la fecha la conserva. Cambiarla se audita junto con el resto del ajuste. El editor de Accesos permite guardar y retirar la fecha de un ajuste personal de módulo. La ampliación a permisos individuales se documenta más abajo.

- Pasó en SQLite local: `21 passed, 7 warnings in 6.35s` (`test_accesos_niveles.py` y `test_regression_users_reports_permissions.py`).
- Pasó la generación SQL PostgreSQL offline: `ALTER TABLE user_module_blocks ADD COLUMN expires_on DATE;`.
- No se ejecutó la migración en PostgreSQL local: `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`.

- Pasó backend: 74 passed, 9 warnings in 108.05s.
- Pasó Chromium con FastAPI local: PUT 200; la fecha persistió al recargar y quitarla conservó el ajuste read.
- Pasó PostgreSQL 16 local desechable: upgrade hasta 20261221_03 (head), expires_on date:YES; downgrade: columnas expires_on=0; reaplicación a head exit 0.


## 37-P-08 · Plantillas integradas en #344

Instructor, Comercial y Auditor junior están integrados en `1aee376`. La confirmación valida la versión y la revisión. Un cambio confirmado genera un evento de auditoría.

- Pasó backend: `83 passed, 9 warnings in 130.16s`.
- Pasó Chromium con FastAPI local: `PASS Instructor | vista previa 2 cambios | PUT 200 | persistencia al recargar`; `PASS Comercial | vista previa 2 cambios | PUT 200 | persistencia al recargar`; `PASS Auditor junior | vista previa 1 cambios | PUT 200 | persistencia al recargar`.
- No se ejecutó en producción: publicación en pausa.

## 37-P-09 · Permisos individuales con fecha de fin

El superadministrador puede fijar una fecha inclusiva de Lima o quitar solo la fecha. Al día siguiente se aplica el rol y el límite del módulo. La retirada del ajuste está disponible incluso si el módulo se cerró. La migración `20261221_15` añade una columna opcional sin fijar fecha para datos anteriores. Las fechas quedan en `user.access_updated` dentro de la misma transacción.

✅ Pasaron `test_permission_expirations.py`, `test_accesos_niveles.py` y `test_modulos_por_persona.py` en SQLite temporal, incluida la migración reversible en memoria. Se comprobaron permisos concedidos y restringidos, fecha inválida, otra organización, auditoría, plantilla y herencia. La suite web incluye `vigencia-permisos.mjs`. Edge usó respuestas simuladas.

```text
================= 88 passed, 11 warnings in 152.34s (0:02:32) =================
ℹ tests 317
ℹ suites 0
ℹ pass 317
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 60862.9597
TSC_EXIT=0
ESLINT_EXIT=0
Edge 159.0.4402.55
390px light | cambio de persona, plantilla, fallo y reintento, quitar fecha, heredar y conceder | módulo intacto | limpieza con módulo cerrado | 7 PUT simulados | desborde 0px | red 0 | errores JS 0
1440px dark | cambio de persona, plantilla, fallo y reintento, quitar fecha, heredar y conceder | módulo intacto | limpieza con módulo cerrado | 7 PUT simulados | desborde 0px | red 0 | errores JS 0
```

⏭️ No se ejecutó la migración sobre bases con datos ni en producción. La compilación completa se delega al CI por espacio local limitado.

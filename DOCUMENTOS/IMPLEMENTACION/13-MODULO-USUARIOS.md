# Implementación — Módulo Usuarios

> [Requisitos del directorio](../PLANIFICACION/13-MODULO-USUARIOS.md) · Revisión del 14 de diciembre de 2026.

---

## Checklist de implementación

### Vista Cards (agrupada por rol)

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Grupos por rol: Super Admins / Administradores / Carnalitos / Clientes / Aliados | ✅ | `users/page.tsx` · Grupos del directorio |
| 2 | Avatar con iniciales y hue por nombre | ✅ | `users/page.tsx` → `getInitials()` + `getAvatarHue()` |
| 3 | Nombre completo + email | ✅ | `users/page.tsx` |
| 4 | Badge estado Activo/Inactivo | ✅ | `users/page.tsx` → `getStatusBadgeClass()` |
| 5 | Cargo (job_title) | ✅ | `users/page.tsx` |
| 6 | Área de acceso derivada del rol | ✅ | `users/page.tsx` → `getAccessLabel(user.role_code)` |
| 7 | Último acceso (relativo: Hoy / Ayer / Hace N días) | ✅ | `users/page.tsx` → `lastLoginLabel()` |
| 8 | Fecha de creación | ✅ | `users/page.tsx` → `formatDate()` |
| 9 | Borde con color según si está activo o inactivo | ✅ | `users/page.tsx` → `borderLeft: user.is_active ? success : muted` |

### Vista Tabla

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 10 | Columnas: Avatar, Nombre/Email, Cargo, Rol, Estado, Último acceso, Acciones | ✅ | `users/page.tsx` |
| 11 | Toggle vista cards/tabla | ✅ | `users/page.tsx` → `LayoutGrid` / `List` icons |

### Filtros

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 12 | Búsqueda por nombre, email o rol | ✅ | `users/page.tsx` → `query` state |
| 13 | Pills clickables con conteo por rol | ✅ | `users/page.tsx` · Filtros del directorio y conteos por rol |
| 14 | Filtro por estado (activo / inactivo) | ✅ | `users/page.tsx` → `statusFilter` |
| 15 | Rango fechas de creación (desde/hasta) | ✅ | `users/page.tsx` → `createdFrom` / `createdTo` |
| 16 | Rango fechas de actualización | ✅ | `users/page.tsx` → `updatedFrom` / `updatedTo` |

### Acciones por rol

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 17 | Ver todos los usuarios: admin/super_admin | ✅ | `users/page.tsx` |
| 18 | Crear usuario: admin/super_admin | ✅ | `users/page.tsx` → `<UserForm />` |
| 19 | Editar nombre y cargo: admin/super_admin | ✅ | `users/page.tsx` → modal edit |
| 20 | Activar/desactivar: toggle en modal edit | ✅ | `users/page.tsx` → `toggle-switch` |
| 21 | Cambiar rol: **solo super_admin** | ✅ | `users/page.tsx` → `{isSuperAdmin && <select rol>}` |
| 22 | Envía `role_code` solo cuando el superadministrador elige un rol distinto | ✅ | `users/page.tsx` · `handleSaveEdit` |
| 23 | Eliminar usuario: **solo super_admin** | ✅ | `users/page.tsx` → `{isSuperAdmin && <button Eliminar>}` |
| 24 | Ver detalle completo (modal) | ✅ | `users/page.tsx` → modal `viewOpen` con todos los campos |

### Backend (ya implementado previamente)

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 25 | `PUT /users/{id}` acepta `role_code` solo si super_admin | ✅ | `users/routers/router.py` → validación de rol en update |
| 26 | `DELETE /users/{id}` solo super_admin | ✅ | `users/routers/router.py` |

---

## Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `frontend/src/app/(admin)/dashboard/users/page.tsx` | Agregado `import { QK }` + reemplazado `["users"]` por `QK.users()` en 4 ocurrencias. **Nuevo:** link "Ver auditoría →" en el modal de edición que abre `/dashboard/audit?entity_type=users&entity_id={user.id}` en nueva pestaña |
| `frontend/src/app/(admin)/dashboard/audit/page.tsx` | **Nuevo:** soporte para `?entity_type=X&entity_id=N` via `useSearchParams`; nuevo input "ID específico" y nuevo state `filterEntityId`. Componente envuelto en `<Suspense>` para evitar el bailout de SSG (mismo patrón que `/login`). Banner descriptivo cuando el filtro por ID está activo |

---

## Archivos de referencia (sin cambios necesarios)

| Archivo | Rol |
|---------|-----|
| `frontend/src/lib/api/users.ts` | `getUsers()`, `updateUser()`, `deleteUser()` |
| `frontend/src/components/forms/user-form.tsx` | Formulario de creación de usuario |
| `backend/app/modules/users/routers/router.py` | CRUD completo de usuarios con guards de rol |

---

## Pendientes

| # | Pendiente | Razón |
|---|-----------|-------|
| ~~13-P-01~~ | ~~Anti-patrón useEffect/setUsers~~ | ✅ **Implementado** en sesión anterior |
| ~~13-P-02~~ | ~~Auditoría de cambios de usuario en la UI~~ | ✅ **Implementado**: link "Ver auditoría →" en el modal de edición del usuario que abre `/dashboard/audit?entity_type=users&entity_id={id}` en nueva pestaña. La página de auditoría ahora lee `useSearchParams` y aplica los filtros automáticamente. Además tiene un input adicional para filtrar por ID específico desde la UI |
| ~~13-P-03~~ | ~~Error genérico para email duplicado~~ | ✅ **Implementado** en sesión anterior |
| ~~13-P-04~~ | ~~`PUT /users/{id}` y `DELETE /users/{id}` no filtran por `organization_id`~~ | ✅ **Resuelto 2026-08-09**: ambos endpoints re-chequean `user.organization_id != current_user.organization_id` después del `get_by_id`, devolviendo 404 (no 403 — no se confirma que el recurso exista fuera del tenant, mismo patrón que `client_service.get_or_404`). No se tocó la lógica de roles existente (admin↔super_admin/admin), este fix es ortogonal y va antes. Verificado en `tests/test_users_security_isolation.py`: edición/borrado cross-tenant → 404 en ambos verbos; edición dentro de la misma organización sigue funcionando igual. |
| ~~13-P-05~~ | Aliados en filtros y tarjetas de Usuarios | [Pruebas de directorio](#verificación-de-13-p-05). En revisión. |
| ~~13-P-06~~ | Recuperación por correo, códigos de respaldo y ayuda desde Usuarios | [Pruebas de los cinco roles y del borrado](#verificación-de-13-p-06). En revisión. |
| ~~13-P-07~~ | Archivo, borrado del perfil automático y ojo en Ingresar | [Verificación de baja de cuentas](#verificación-de-13-p-07). |
| ~~13-P-08~~ | Baja definitiva con auditoría anonimizada | [Pruebas de baja y reutilización del correo](#verificación-de-13-p-08). |
| ~~13-P-09~~ | Enlace manual y códigos visibles mientras se habilita el correo | [Prueba en Chrome](#verificación-de-13-p-09). |

## Verificación de 13-P-05

En **Equipo → Usuarios**, elegir **Aliado** o buscar «aliados». Al pasar de tarjetas a tabla se conservan el filtro y los resultados. Una cuenta se cuenta una sola vez. Editar el nombre de un aliado conserva su rol y no envía `role_code`. El alta y las asignaciones a proyectos se mantienen separadas del filtro.

| Control | Resultado observado |
|---|---|
| ✅ Pasó · [test de Usuarios](../../PY-MK/frontend/tests/users-partners.mjs), seis cuentas sintéticas, dos aliadas, combinaciones de texto y estado y edición simulada | `ℹ tests 6` · `ℹ pass 6` · `ℹ fail 0` · `ℹ skipped 0` · `ℹ duration_ms 3024.1633` |
| ✅ Pasó · permisos y alcance, `test_users_security_isolation.py` y `test_regression_users_reports_permissions.py` sobre SQLite de prueba | `10 passed, 2 warnings in 7.44s` |
| ✅ Pasó · suite de interfaz antes de ampliar con los dos casos de edición | `ℹ tests 242` · `ℹ pass 242` · `ℹ fail 0` · `ℹ skipped 0` |
| ⏭️ No se ejecutó · compilación local limpia | Espacio limitado en la laptop. Verificar el build de GitHub Actions en la revisión. |
| ⏭️ No se ejecutó · cambios con cuentas reales | Producción en pausa. Se probó el formulario con datos y respuestas simulados. |

## Verificación de 13-P-06

### Cómo recuperar el acceso

1. **Con correo**. En Ingresar → ¿Olvidaste tu contraseña? → Correo se pide el correo registrado. El mensaje de confirmación es igual incluso si la cuenta está inactiva o no existe. El enlace personal dura 15 minutos. Hasta tres enlaces personales vigentes por cuenta para que repetir una solicitud no invalide el anterior.
2. **Sin acceso al buzón**. Antes de perder la sesión, abrir el menú de usuario → Códigos de respaldo y confirmar la contraseña. Guardar los cinco códigos en un lugar seguro. Duran hasta un año y se muestran una vez. Para volver a entrar, elegir Código e indicar el correo, un código y la nueva contraseña. Tras usar uno, generar un juego nuevo. Se revoca el lote entero.
3. **Con asistencia**. En Equipo → Usuarios → Ver perfil → Restablecer contraseña, un administrador puede solicitar el envío al correo registrado de colaboradores y clientes de su alcance. El superadministrador también puede hacerlo para administradores y aliados. Solo el superadministrador puede generar un enlace manual de 24 horas. Comprobar primero la identidad por un canal conocido y entregarlo en privado. Los superadministradores recuperan su propia cuenta por correo o código. Nadie elige la contraseña de otra persona.

Los enlaces viajan en el fragmento de la URL. La interfaz lo retira al guardar la nueva contraseña. El servidor almacena únicamente resúmenes criptográficos. Un restablecimiento invalida los demás enlaces, códigos y sesiones, y solicita un aviso al titular. Desactivar la cuenta o cambiarle el rol invalida las pruebas anteriores. Se mantiene el control de organización y de línea de negocio.

### Preparación de un entorno autorizado

- Aplicar la revisión de Alembic `20261222_05` tras `20261222_01` en la rama de publicación en el ciclo normal de despliegue, con respaldo verificado antes de intervenir una base con datos. El retroceso de esta migración elimina los medios de recuperación nuevos.
- Configurar `RECOVERY_ORIGIN` con el origen HTTPS fijo del portal, sin rutas. Definir el remitente, servidor, puerto y autenticación SMTP en la configuración privada del entorno. En producción se exige TLS o SSL. Usar el prefijo `STAGING_` para las variables del archivo de pruebas previo al despliegue. Si falta la configuración no sale correo. La respuesta pública no demuestra entrega.
- Validar con un buzón controlado la recepción del enlace y del aviso. Probar caducidad, segundo uso, cierre de sesiones y cuenta inactiva. No pegar enlaces, códigos ni contenido de correo en tickets, capturas o registros.

[Pruebas de recuperación](../../PY-MK/backend/tests/test_account_recovery.py) · [Servicio](../../PY-MK/backend/app/modules/auth/services/recovery.py) · [Formulario](../../PY-MK/frontend/src/components/usuarios/recovery-form.tsx) · [Guía de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

### Controles en el entorno aislado

**✅ Pasó · Backend con SQLite desechable**. Recuperación, enlaces, permisos entre organizaciones, filtro por líneas, borrado, autenticación y avisos. La primera revisión del caso de líneas devolvió `AssertionError: assert 500 == 404`. Faltaba clasificar la tabla de recuperación por persona. La repetición cubre el rechazo de otra línea y el envío permitido dentro de la propia.

```text
============================= test session starts =============================
================= 145 passed, 5 warnings in 230.31s (0:03:50) =================
TEST_EXIT=0 SQLITE_TEMP_REMOVED=True
```

**✅ Pasó · Segunda ejecución focalizada**. Certificado SMTP con transporte simulado, dirección individual sin buzón general, colaborador recién creado, avisos y alcance. Hay casos repetidos entre ambas ejecuciones.

```text
============================= test session starts =============================
=============== 14 passed, 31 deselected, 2 warnings in 11.59s ================
TEST_EXIT=0 SQLITE_TEMP_REMOVED=True
```

**✅ Pasó · Interfaz, tipos y lint**

```text
TSC_EXIT=0
LINT_EXIT=0
ℹ tests 344
ℹ suites 0
ℹ pass 344
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 78641.974
NODE_EXIT=0
```

**✅ Pasó · Compilación del portal**

```text
✓ Compiled successfully in 74s
  Running TypeScript ...
  Finished TypeScript in 2.0min ...
  Generating static pages using 13 workers (0/67) ...
  Generating static pages using 13 workers (16/67)
  Generating static pages using 13 workers (33/67)
  Generating static pages using 13 workers (50/67)
✓ Generating static pages using 13 workers (67/67) in 9.3s
├ ○ /clave
├ ○ /login
├ ○ /recuperar
BUILD_EXIT=0
```

**✅ Pasó · Chrome local con API temporal y correo interceptado**

```text
CHROMIUM=158.0.8127.108
LOGIN_LINK=OK EMAIL_MOCK=OK SAVE=OK FRAGMENT_REMOVED=OK
LOGIN_NEW=OK MENU=OK BACKUP_CODES=5 CLEARED_ON_CLOSE=OK
MOBILE_390_320=OK MISMATCH=OK BACKUP_RESET=OK
USERS=OK ADMIN_OPTIONS=2 MANUAL_LINK=OK
QA_SERVERS_STOPPED=OK
QA_FOLDER_REMOVED=True
```

**✅ Pasó · PostgreSQL 16 temporal, migración y consumo simultáneo de un código**

```text
ALEMBIC upgrade head EXIT=0
ALEMBIC upgrade head EXIT=0
ALEMBIC check EXIT=0
ALEMBIC downgrade 20261222_04 EXIT=0
ALEMBIC upgrade head EXIT=0
PG16_PARALLEL_REQUESTS=2 SUCCESS=1
PG_TEMP_REMOVED=True
```

**✅ Pasó · Validación de Compose con valores ficticios y staging sobre su base**

```text
docker-compose.yml SYNTHETIC_CONFIG_EXIT=0
docker-compose.staging.yml SYNTHETIC_CONFIG_EXIT=0
docker-compose.prod.yml SYNTHETIC_CONFIG_EXIT=0
```

**✅ Pasó · Generación de códigos en los cinco perfiles**. Chrome local, un contexto limpio por perfil y datos de prueba.

```text
CHROMIUM=158.0.8127.108
partner LOGIN=OK BACKUP_CODES=5 CLEARED_ON_CLOSE=OK
client LOGIN=OK BACKUP_CODES=5 CLEARED_ON_CLOSE=OK
collaborator LOGIN=OK BACKUP_CODES=5 CLEARED_ON_CLOSE=OK
admin LOGIN=OK BACKUP_CODES=5 CLEARED_ON_CLOSE=OK
super_admin LOGIN=OK BACKUP_CODES=5 CLEARED_ON_CLOSE=OK
QA_SERVERS_STOPPED=OK
QA_FOLDER_REMOVED=True
```

**❌ Falló · [Primer CI](https://github.com/marksato13/py-00/actions/runs/49849643157/job/153605076784) en 9132266**. Faltaba clasificar la tabla en el inventario. La prueba de extremo a extremo quedó omitida por la dependencia del servidor.

```text
FAILED tests/test_empezar_de_cero.py::test_toda_tabla_esta_clasificada - AssertionError: assert frozenset({'a...ements', ...}) == {'acceptance_...artners', ...}
=========== 1 failed, 1732 passed, 64 warnings in 317.78s (0:05:17) ============
```

**✅ Pasó · Repetición local tras clasificar la recuperación como dato temporal**. Pruebas de inventario y recuperación sobre SQLite de prueba. El resultado de la ejecución completa se consulta en el [PR #473](https://github.com/marksato13/py-00/pull/473/checks).

```text
============================= test session starts =============================
================== 47 passed, 2 warnings in 62.37s (0:01:02) ==================
TEST_EXIT=0 SQLITE_TEMP_REMOVED=True
```

**⏭️ No se ejecutó · Entrega a buzón real, migración en una base persistente ni acciones en producción.** Esta validación usa correo interceptado y datos sintéticos. El CI del PR comprueba la suite completa del servidor, el contrato, el navegador y los análisis de seguridad.

## Borrado de cuentas y conservación del historial

Revisión de `main` en [ecdddad](https://github.com/marksato13/py-00/commit/ecdddad45a37035320d6a06fcf27923d4dbc9a9a), sin consultar datos de usuarios de producción. [Pantalla de Usuarios](https://github.com/marksato13/py-00/blob/ecdddad45a37035320d6a06fcf27923d4dbc9a9a/PY-MK/frontend/src/app/%28admin%29/dashboard/users/page.tsx) y [reglas del servidor](https://github.com/marksato13/py-00/blob/ecdddad45a37035320d6a06fcf27923d4dbc9a9a/PY-MK/backend/app/modules/users/routers/router.py).

| Situación | Cómo interpretarla |
| --- | --- |
| No aparece Eliminar o responde 403 | Solo superadministración puede borrar usuarios de su organización. |
| No se habilita la confirmación individual | La confirmación pide el correo exacto de la cuenta. La palabra ELIMINAR corresponde a la operación en lote. |
| Responde 404 | No existe un usuario accesible con ese identificador en la organización actual. |
| Responde 409 por último superadministrador | Debe quedar otro superadministrador activo con acceso verificado. |
| Responde 409 por datos asociados | El servidor protege referencias de otras tablas y rechazos de integridad de la base. Desactivar conserva esos vínculos. |
| Cuenta sin referencias protegidas | Un superadministrador puede eliminarla desde Usuarios mediante la confirmación individual. Es una acción irreversible. |

**Por qué una cuenta nueva también puede estar protegida.** Al crear un colaborador, la plataforma crea su perfil. Ya existe una referencia obligatoria a la cuenta aunque la persona nunca haya iniciado sesión. Otros ejemplos son las participaciones en proyectos y la autoría de un evento de auditoría. El servidor excluye de ese control los permisos y enlaces de acceso. Los registros temporales de recuperación se eliminan con la cuenta cuando procede su borrado.

**Recomendación de archivo.** Para retirar una identidad que tiene historial, desactivar el acceso y conservar el registro. Si hace falta liberar el correo, diseñar aparte una acción auditada de archivo que conserve el ID, quite la cuenta del listado activo y revoque sesiones y medios de recuperación. Antes de permitir la reutilización de la dirección, vincular todas las sesiones al ID inmutable y verificar que un token anterior nunca pueda autenticar a la nueva persona. Revisar también los registros que usan correo para enlazar identidades. Este documento no autoriza borrar datos, editar referencias históricas ni liberar direcciones.

## Verificación de 13-P-07

En **Usuarios → Acciones**, **Eliminar** puede retirar el perfil automático sin contenido de una cuenta sin actividad ni referencias protegidas. **Archivar cuenta** revoca accesos, invalida la recuperación, retira la cuenta del directorio y permite registrar de nuevo su correo. El identificador original sigue enlazado al historial. El titular nuevo recibe credenciales independientes. El ojo de Ingresar funciona con teclado y conserva el valor del campo.

- ✅ Pasó en la rama de desarrollo con una base sintética `96 passed, 3 warnings in 83.92s (0:01:23)`. Se comprobó el borrado del perfil vacío, archivo con un proyecto asociado y rechazo de sesiones anteriores tras reutilizar el correo.
- ✅ Pasó la revisión local del frontend en la rama de desarrollo `RESULTADO_ESLINT=0`, después de la verificación de TypeScript.
- ⏭️ No se ejecutó ninguna baja sobre usuarios reales. La migración de la rama de publicación se valida con el CI de su propio PR.

## Verificación de 13-P-08

En **Usuarios → Acciones → Eliminar**, superadministración confirma con el correo. Si la cuenta está desactivada y sus únicas referencias son de auditoría, se elimina la cuenta en la misma transacción que anonimiza los eventos asociados. Se conservan la acción, la fecha y los recursos ajenos a la cuenta. El nuevo evento de baja registra al superadministrador que la realizó sin conservar el identificador eliminado. Proyectos y otros vínculos de negocio siguen bloqueando la eliminación.

Las sesiones antiguas que solo identificaban la cuenta por correo se rechazan en producción. Si una persona aún tiene una sesión de ese tipo, vuelve a ingresar para obtener una vinculada a su ID. Esta entrega no agrega una migración ni dispara bajas al desplegar.

- ✅ Pasó la suite de baja de cuentas con datos sintéticos. Probó conservación de eventos, rechazo de baja con proyecto asociado, permisos, reversión y nuevo acceso con el correo liberado.
- ⏭️ No se ejecutó una baja de cuentas reales como parte de las pruebas.

## Verificación de 13-P-09

En **Usuarios → Acciones**, el superadministrador elige **Restablecer contraseña** para otra cuenta elegible o **Mis códigos de respaldo** en su propia fila. Sigue disponible el acceso a códigos desde el menú personal. **¿Olvidaste tu contraseña?** abre el formulario de código mientras el correo está deshabilitado.

Para mostrar la opción de correo luego de probar SMTP y RECOVERY_ORIGIN, establecer NEXT_PUBLIC_RECOVERY_EMAIL_ENABLED=true y reconstruir la imagen del frontend.

- ✅ Chrome local con cuentas y respuestas sintéticas. `CHROME: CODIGO_DIRECTO=OK ENLACE_SUPERADMIN=OK CODIGOS_PERSONALES=OK`.
- ✅ Compilación inicial del frontend. Se generaron las 66 rutas y TypeScript pasó.
- ⏭️ No se ejecutaron restablecimientos con cuentas reales.

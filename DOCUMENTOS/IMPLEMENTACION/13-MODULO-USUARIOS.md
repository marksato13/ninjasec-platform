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

## Verificación de 13-P-05

En **Equipo → Usuarios**, elegir **Aliado** o buscar «aliados». Al pasar de tarjetas a tabla se conservan el filtro y los resultados. Una cuenta se cuenta una sola vez. Editar el nombre de un aliado conserva su rol y no envía `role_code`. El alta y las asignaciones a proyectos se mantienen separadas del filtro.

| Control | Resultado observado |
|---|---|
| ✅ Pasó · [test de Usuarios](../../PY-MK/frontend/tests/users-partners.mjs), seis cuentas sintéticas, dos aliadas, combinaciones de texto y estado y edición simulada | `ℹ tests 6` · `ℹ pass 6` · `ℹ fail 0` · `ℹ skipped 0` · `ℹ duration_ms 3024.1633` |
| ✅ Pasó · permisos y alcance, `test_users_security_isolation.py` y `test_regression_users_reports_permissions.py` sobre SQLite de prueba | `10 passed, 2 warnings in 7.44s` |
| ✅ Pasó · suite de interfaz antes de ampliar con los dos casos de edición | `ℹ tests 242` · `ℹ pass 242` · `ℹ fail 0` · `ℹ skipped 0` |
| ⏭️ No se ejecutó · compilación local limpia | Espacio limitado en la laptop. Verificar el build de GitHub Actions en la revisión. |
| ⏭️ No se ejecutó · cambios con cuentas reales | Producción en pausa. Se probó el formulario con datos y respuestas simulados. |

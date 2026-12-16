# Módulo: Usuarios

**Ruta:** `/dashboard/users`
**Acceso:** `super_admin` (total) | `admin` (parcial)

---

## ¿Qué es?

El directorio reúne al equipo interno, clientes y aliados de la organización. Desde Usuarios se puede ubicar una cuenta sin asignarla a un proyecto ni concederle acceso a sus datos.

---

## Campos de un usuario

| Campo | Descripción |
|-------|-------------|
| Nombre completo | Nombre y apellidos |
| Email | Identificador único / login |
| Rol | super_admin / admin / collaborator / client / partner |
| Cargo | Función o puesto (ej: "Pen Tester Sr.") |
| Estado | Activo / Inactivo |
| Acceso | Área de acceso derivada del rol |
| Último acceso | Fecha del último login |
| Creado | Fecha de creación de la cuenta |

---

## Vistas disponibles

### Vista Cards (por rol)
Los usuarios se agrupan por rol con encabezado de sección:
- **Super Admins** (badge celeste)
- **Administradores** (badge azul)
- **Colaboradores** (badge verde)
- **Clientes** (badge ámbar)
- **Aliados** (cuentas externas)

Cada card muestra: avatar, nombre, email, badge de estado (Activo/Inactivo), cargo, área de acceso, último acceso y fecha de creación.

### Vista Tabla
Filas compactas con avatar, nombre/email, cargo, rol, estado, último acceso y acciones.

---

## Filtros disponibles

- Búsqueda por nombre, email o rol
- Filtro por rol (pills clickables con conteo)
- Filtro por estado (activo / inactivo)
- Rango de fechas de creación
- Rango de fechas de actualización

---

## 13-P-05 · Encontrar aliados en Usuarios

1. En **Equipo → Usuarios**, los perfiles con acceso al directorio ven el filtro **Aliado** con la cantidad de cuentas de ese rol. Los filtros por rol y estado se combinan con el texto de búsqueda.
2. Buscar por `aliado`, `aliados` o el código `partner`. La misma persona debe aparecer una sola vez en el grupo **Aliados** y en la tabla, también al limpiar filtros.
3. El filtro solo modifica la vista. Dar de alta una cuenta de aliado externo sigue reservado al superadministrador. No se incorpora un rol nuevo al selector de cambio de rol ni se da acceso a pagos.
4. La cuenta aliada continúa fuera del selector de personal interno de Carnalitos. La participación de un aliado en un proyecto se gestiona desde Alianzas.

## Acciones disponibles

| Acción | super_admin | admin |
|--------|:-----------:|:-----:|
| Ver todos los usuarios | ✅ | ✅ |
| Crear usuario | ✅ | ✅ |
| Editar nombre y cargo | ✅ | ✅ |
| Activar / desactivar cuenta | ✅ | ✅ |
| Cambiar rol | ✅ | ❌ |
| Eliminar usuario | ✅ | ❌ |
| Ver detalle completo | ✅ | ✅ |

---

## Toggle de estado (activo/inactivo)

El interruptor en el modal de edición permite activar o desactivar una cuenta sin eliminarla. Un usuario inactivo no puede hacer login pero su historial se conserva.

---

## Relación con otros módulos

- Los usuarios con rol `collaborator` tienen un perfil en el módulo **Colaboradores**
- Los usuarios con rol `client` tienen acceso al **Portal Cliente** y están vinculados a una empresa cliente
- Todos los cambios de usuarios quedan registrados en **Auditoría**

---

## Datos técnicos

- Endpoint: `GET /api/v1/users`
- Crear desde el panel con `POST /api/v1/users/`
- Editar en el panel con `PUT /api/v1/users/{id}`
- Eliminar: `DELETE /api/v1/users/{id}` (solo super_admin)

## 13-P-07 · Retirar cuentas y conservar su historial

- Superadministración puede quitar el perfil automático sin contenido y borrar una cuenta sin referencias de negocio. La base debe conservar toda referencia histórica.
- Si hay historial, archivar quita la cuenta de Usuarios, revoca los accesos, impide reactivarla y libera su correo para otra cuenta. Las sesiones anteriores quedan rechazadas aunque se use el mismo correo.
- Mostrar y ocultar la contraseña de Ingresar con un botón de ojo accesible por teclado.

## 13-P-06 · Recuperar acceso a la cuenta

- Desde Ingresar, pedir un enlace al correo registrado. Responder igual para direcciones desconocidas, cuentas inactivas y solicitudes aceptadas. Limitar solicitudes y no bloquear el ingreso. Una solicitud pública no debe anular el enlace que entregó un administrador.
- Desde la propia cuenta, confirmar la contraseña actual para generar códigos de respaldo visibles una sola vez. Renovarlos revoca el juego anterior. Sin sesiones, un código válido junto con el correo permite elegir una contraseña.
- Desde Usuarios, el administrador de la línea puede solicitar el envío a colaboradores y clientes visibles. El superadministrador puede además emitir manualmente el enlace existente para una cuenta activa de su organización, excepto superadministradores. Nadie escribe la contraseña de otra persona ni cambia el destinatario desde esta operación.
- Probar los cinco perfiles, vigencia, doble uso, aislamiento, límites, rechazo de direcciones inválidas y fallo de correo. Al completar el cambio se invalidan sesiones y medios de recuperación anteriores. La auditoría no contiene contraseñas, enlaces ni códigos.
- El análisis del borrado de usuarios con historial es de solo lectura y se mantiene la protección de sus referencias.

## 13-P-08 · Borrado con auditoría anonimizada

- Permitir a superadministración borrar cuentas inactivas cuando solo tengan vínculos de auditoría y permisos temporales, sin perder eventos.
- Limpiar el actor, la referencia a la cuenta y los metadatos que la identifiquen en la misma transacción. Conservar proyectos y otras referencias de negocio.
- En producción, exigir sesiones vinculadas al ID de cuenta para impedir que un token antiguo se acepte al reutilizar el correo.

## 13-P-09 · Recuperación visible mientras se habilita el correo

- Mostrar el restablecimiento manual en el menú de acciones de las cuentas elegibles para superadministración.
- Abrir la recuperación con el formulario de código cuando el correo no esté habilitado. Mantener la generación personal desde el menú de cuenta.

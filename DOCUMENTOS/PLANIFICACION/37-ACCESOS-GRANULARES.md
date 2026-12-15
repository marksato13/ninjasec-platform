# Accesos por persona y por línea — contrato (37-P)

[Estado y evidencia](../IMPLEMENTACION/37-ACCESOS-GRANULARES.md) · Revisión del 2026-12-14. El módulo incluye niveles, permisos finos (#340), plantillas (#344) y fecha de fin de ajustes por módulo (#341). Queda pendiente la caducidad de permisos finos.

## Acceso efectivo

El nivel efectivo combina el rol, las líneas de negocio y los ajustes personales.

| Nivel | Qué permite |
|---|---|
| `none` | No ve el módulo: ni el menú ni la API (403) |
| `read` | Ve el módulo, pero el backend rechaza toda escritura (POST/PUT/PATCH/DELETE → 403) |
| `write` | Lo que su rol permita (como hasta hoy) |

### Cómo se resuelve el nivel de una persona en un módulo (en este orden)

1. **Rol**: `write` si el rol puede usar alguna pantalla del módulo; si no, `none`. Es el techo: nada lo supera.
2. **Familia de línea**: un módulo Sec o Dev de una familia en la que la persona no trabaja → `none`.
3. **Política de la línea**: cada línea puede limitar un módulo a `read` o `none` para sus miembros. Si la persona está en varias, gana la más generosa (una línea que no define nada no limita).
4. **Ajuste personal**: el super_admin puede fijar el nivel de una persona en un módulo. Gana sobre la línea, nunca sobre el rol.

super_admin y cliente no entran en este cálculo: el super_admin lo tiene todo y el cliente usa el portal.

### Permisos finos (capacidades)

Los permisos finos regulan operaciones concretas dentro de cada módulo. El permiso inicial fue el de instructor.

| Código | Etiqueta | Qué da | Por defecto |
|---|---|---|---|
| `training.instructor` | Instructor de rutas | Ver el avance del equipo, editar rutas y módulos, asignar rutas, validar avances y atender pedidos de repositorio (`/study/team`, `/study/plans/*` en escritura, `/study/progress/*/validate`, `/study/repository-access`) | admin: sí. Colaborador: no, se le puede dar |

Se puede conceder o retirar por persona (ajuste personal). Requiere que el módulo esté al menos en `read`.

El [PR #340](https://github.com/marksato13/ninjasec-platform/pull/340) añadió tres permisos en 37-P-07.

| Código | Operación |
|---|---|
| `training.verify_certifications` | Validar certificaciones de colaboradores con acceso de escritura en Formación. |
| `reports.export` | Exportar reportes consolidados en PDF y XLSX. |
| `projects.view_budget` | Ver el importe en proyectos a los que la persona ya tiene acceso. |

## API (prefijo `/api/v1`)

Todo lo de gestión es solo para `super_admin`. Cada cambio queda en auditoría (`user.access_updated`, `line.access_updated`).

### `GET /module-access/matrix` → `MatrizAccesos`

```ts
type Nivel = "none" | "read" | "write";
type Origen = "role" | "family" | "line" | "user";

interface MatrizAccesos {
  levels: Nivel[];                         // ["none","read","write"]
  modules: { code: string; label: string; group: string; family: "sec" | "dev" | null; roles: string[] }[];
  capabilities: { code: string; label: string; description: string; module: string; roles: string[] }[];
  lines: { id: number; name: string; family: string | null; policies: Record<string, Nivel> }[];
  users: {
    user_id: number; full_name: string; email: string; role_code: string; is_active: boolean;
    line_ids: number[];
    modules: Record<string, { level: Nivel; source: Origen; override: Nivel | null }>;
    module_expirations?: Record<string, string>;
    permission_expirations?: Record<string, string>;
    capabilities: Record<string, { granted: boolean; source: "role" | "user"; override: boolean | null }>;
  }[];
}
```

### `PUT /module-access/{user_id}/levels`

Cuerpo `{ modules?: Record<string, Nivel | null>, module_expirations?: Record<string, string | null>, capabilities?: Record<string, boolean | null>, permission_expirations?: Record<string, string | null> }`. `null` quita el ajuste personal (vuelve a mandar rol y línea). Solo lo enviado cambia. Devuelve la fila de `users` actualizada. 404 si la persona es de otra organización; 422 si el módulo o el permiso no existe, si la persona es super_admin o cliente, o si el nivel supera lo que permite su rol.

En 37-P-09, [`module_expirations`](../../PY-MK/frontend/src/lib/api/accesos.ts#L65) asigna a cada módulo una fecha ISO inclusiva en hora de Lima. Al día siguiente se recupera el nivel heredado vigente. Omitir la fecha conserva la actual y enviar `null` la retira sin borrar el ajuste. Los permisos individuales usan `permission_expirations` con las mismas fechas de Lima para concesiones y restricciones. La matriz solo devuelve fechas de permisos vigentes y aplicables al rol. Una fecha sola no revive un permiso vencido. Para renovarlo hay que indicar expresamente el valor en `capabilities` y, si corresponde, su nueva fecha. Volver a heredar retira también la fecha. Una plantilla que pisa un permiso con fecha exige resolver primero esa vigencia.

### `PUT /module-access/lines/{line_id}`

Cuerpo `{ policies: Record<string, "read" | "none" | null> }`. `null` quita el límite. Devuelve la línea actualizada. 404 si la línea es de otra organización.

### `GET /module-access/me` (cualquier usuario del panel)

```ts
interface MiAcceso { role: string; modules: Record<string, Nivel>; menus: Record<string, Nivel>; capabilities: string[] }
// menus: ruta del menú ("/dashboard/leads") → nivel del módulo al que pertenece
```

Para que el frontend oculte lo que no se puede usar. El backend lo impide igualmente.

Las rutas antiguas (`GET /module-access`, `PUT /module-access/{user_id}` con `blocked`) siguen funcionando: `blocked` equivale a `none`.

## Plantillas de acceso 37-P-08

La versión 1 define tres plantillas. Cada una propone cambios puntuales sobre los
permisos efectivos de una persona. El rol y la familia de línea siguen
determinando qué ajustes son elegibles. Un módulo incluido que ya tiene fecha de fin requiere resolverla antes de aplicar la plantilla. Cualquier clave que no figure en la
plantilla queda intacta.

| Plantilla | Personas elegibles | Ajustes de módulo | Capacidades |
|---|---|---|---|
| Instructor | Admin o colaborador | `training: write` | `training.instructor: true` |
| Comercial | Admin | `leads: write`, `clients: read`, `quotes: read` | Ninguna |
| Auditor junior | Admin o colaborador con acceso a la línea Sec | `reviews: read` | Ninguna |

La vista previa presenta los cambios y sus niveles efectivos. La confirmación
exige la misma versión de plantilla y revisión del destinatario. Si cambió el
destinatario, responde 409 y solicita recalcular. Si hay un ajuste inválido,
rechaza el conjunto. Aplica los cambios confirmados en una transacción y
registra un único `user.access_updated` con actor, destinatario, versión y
diferencias. Reaplicar sin diferencias no crea un evento de cambio.

Pruebas de aceptación: vista previa y cancelación sin escrituras, rechazo
atómico, conflicto tras un cambio concurrente, reaplicación idempotente,
aislamiento por organización y respeto de los límites de rol y línea.

Solo el superadministrador puede operar sobre personas activas de su propia
organización. `GET /module-access/templates` lista las versiones disponibles.
`GET /module-access/{user_id}/templates/{template_id}` devuelve los cambios,
la versión y una revisión. El `PUT` de la misma ruta confirma con
`{ version, revision }`.

# Roles y Accesos — Ninja Tech

## Perfiles y permisos efectivos

| Rol | Alcance base |
| --- | --- |
| `super_admin` | Administra su organización y las capacidades de los demás perfiles. |
| `admin` | Opera los módulos habilitados dentro de su organización. |
| `collaborator` | Trabaja como Carnalito sobre sus asignaciones y módulos habilitados. |
| `client` | Consulta el portal de su cliente. |
| `partner` | Accede a las entregas y liquidaciones autorizadas por acuerdo. No hereda los permisos internos ni los de otro aliado. |

Las tablas siguientes resumen los cuatro perfiles originales. Para un aliado se revisa el acuerdo de Alianzas. Antes de conceder una acción, comprobar en el servidor la organización, la relación con el registro, el nivel del módulo y la capacidad exigida. La visibilidad del menú por sí sola no concede permisos. Ver [Accesos granulares](37-ACCESOS-GRANULARES.md).

## Matriz de acceso por módulo

### Módulos 01-14

| Módulo | super_admin | admin | collaborator | client |
|--------|:-----------:|:-----:|:------------:|:------:|
| Dashboard principal | ✅ | ✅ | ❌ | ❌ |
| Clientes (CRUD) | ✅ | ✅ | 👁️ ver | ❌ |
| Integraciones | ✅ | ✅ | 👁️ ver | ❌ |
| Dispositivos | ✅ | ✅ | ✅ | ❌ |
| Revisiones de seguridad | ✅ | ✅ | ✅ asignadas | ❌ |
| Tickets de soporte | ✅ | ✅ | ✅ | ✅ propios |
| Leads / CRM | ✅ | ✅ | ❌ | ❌ |
| Reportes | ✅ | ✅ | ❌ | ❌ |
| Colaboradores | ✅ | ✅ | 👁️ ver | ❌ |
| Servicios (catálogo) | ✅ | ✅ | ❌ | ✅ solicitar |
| Proyectos | ✅ | ✅ | ✅ asignados | ❌ |
| Usuarios | ✅ total | ✅ parcial | ❌ | ❌ |
| **Portal — Inventario** | ❌ | ❌ | ❌ | ✅ |
| **Portal — Documentos** | ❌ | ❌ | ❌ | ✅ |
| **Portal — Perfil** | ❌ | ❌ | ❌ | ✅ |

### Módulos 15-22

| Módulo | super_admin | admin | collaborator | client |
|--------|:-----------:|:-----:|:------------:|:------:|
| 15 Postulaciones — bandeja | ✅ | ✅ | ✅ asignadas | ❌ |
| 15 Postulaciones — decidir | ✅ | ✅ | ❌ | ❌ |
| 15 Postular (`POST /job-applications/`) | 🌐 **público, sin autenticación** ||||
| 16 Auditoría | ✅ | Según alcance | ❌ | ❌ |
| 17 Formación · Validar | ✅ | Según capacidad | ❌ | ❌ |
| 17 Aprobar habilidades y documentos | ✅ | ❌ | ❌ | ❌ |
| 18 Alertas — consultar | ✅ | ✅ | ✅ | ❌ |
| 18 Alertas — `POST /refresh` | ✅ | ❌ | ❌ | ❌ |
| 19 Documentos — leer | ✅ | ✅ | ✅ de sus proyectos | ✅ propios |
| 19 Documentos — verificar / tipos | ✅ | ❌ | ❌ | ❌ |
| 20 Configuración — catálogos | ✅ | ✅ | 👁️ | ❌ |
| 21 Declarar desde Formación | ✅ | ✅ | ✅ | ❌ |
| 21 Verificar certificaciones | ✅ | Con capacidad | ❌ | ❌ |
| 22 Tareas | ✅ | ✅ | Asignadas | 👁️ del proyecto |

> ✅ = acceso completo | 👁️ = solo lectura | ✅ asignadas = solo registros que le fueron asignados | ❌ = sin acceso | 🌐 = sin autenticación

### Decisiones por capacidad

- Certificaciones requiere `training.verify_certifications`. El superadministrador dispone de esta capacidad y puede habilitarla para un administrador. El permiso de instructor usa `training.instructor` y se gestiona aparte.
- Para importes de proyectos y exportación de reportes, comprobar `projects.view_budget` y `reports.export` respectivamente.
- Los catálogos de productos, áreas y tipos de proyecto exigen un perfil interno. El portal cliente no consume estos catálogos.

## Aislamiento multi-tenant (`organization_id`)

### Cómo funciona

El `organization_id` viaja en `CurrentUser` y cada servicio filtra por él. El JWT **no** lo transporta: se resuelve desde el usuario en cada request.

```
JWT { sub: email, role, exp }
        ↓
get_current_user() → carga el User de la BD
        ↓
CurrentUser { id, email, role, organization_id }
        ↓
cada query filtra .where(X.organization_id == current_user.organization_id)
```

**El rol responde "qué puedo hacer". El `organization_id` responde "sobre qué datos".** Son dos controles independientes y ambos deben aplicarse: un `super_admin` sigue estando confinado a su organización (`GET /organizations/` devuelve solo la suya).

### Catálogos globales por diseño

Estos modelos **no** llevan `organization_id` y se comparten entre todas las organizaciones:

| Modelo | Por qué es global |
|---|---|
| `Skill` | "FortiGate" significa lo mismo en cualquier organización |
| `DocType` | Tipos de documento normalizados |
| `Role` | Los códigos de rol son del sistema |

### Alcance de catálogos

[Configuración](../IMPLEMENTACION/20-MODULO-CONFIGURACION.md) registra el cierre de `20-P-08` y `20-P-09`. Los productos están acotados a la organización. La unicidad de áreas y tipos de proyecto incluye la organización. `20-P-10` conserva la decisión pendiente sobre los registros globales sin organización.

> **Regla:** todo modelo nuevo con datos de negocio lleva `organization_id`, y toda restricción `unique` sobre un modelo multi-tenant debe ser compuesta con `organization_id`.

---

## Reglas importantes

1. **Un usuario solo puede tener un rol.** No hay roles combinados.
2. **Los clientes NO ven el backoffice** (`/dashboard`). Son redirigidos al portal (`/portal`).
3. **El super_admin es el único que puede**: eliminar usuarios, cambiar el rol de cualquier cuenta, ver la auditoría completa.
4. **Los collaborators** ven el backoffice pero con menú reducido (sin Leads, sin Reportes, sin Usuarios, sin Configuración).
5. La sesión se rige por la configuración vigente de autenticación.
6. **El rol no sustituye al filtro por organización.** Ambos controles se aplican siempre; ver la sección de aislamiento multi-tenant.
7. Consultar las capacidades efectivas antes de verificar una certificación. No extender ese permiso a otros módulos.

---

## Roles previstos para los módulos 23-30

Todavía no implementados. Se documentan aquí para que la matriz nazca decidida:

| Módulo | super_admin | admin | collaborator | client |
|--------|:-----------:|:-----:|:------------:|:------:|
| 23 Topología — ver | ✅ | ✅ | ✅ | 👁️ propia |
| 23 Topología — editar conexiones | ✅ | ✅ | ✅ | ❌ |
| 24 Cumplimiento SGSI | ✅ | ✅ | ✅ evidencia | 👁️ su SoA |
| 25 Riesgos — registrar / valorar | ✅ | ✅ | ✅ | ❌ |
| 25 Riesgos — **aceptar** | ✅ | ✅ | ❌ | ❌ |
| 26 Auditorías — ejecutar | ✅ | ✅ | ✅ asignadas | ❌ |
| 26 Auditorías — informe | ✅ | ✅ auditor líder | ❌ | 👁️ si `closed` |
| 27 Arquitectura empresarial | ✅ | ✅ | 👁️ | ❌ |
| 28 NetDoctor — modo guiado | ✅ | ✅ | ✅ | ❌ |
| 28 NetDoctor — **SSH / remediación** | ✅ | ❌ | ❌ | ❌ |
| 29 Catálogo de equipos | ✅ | ✅ | 👁️ | ❌ |
| 30 SOAR — ver eventos | ✅ | ✅ | ✅ | 👁️ los suyos |
| 30 SOAR — **bloqueo automático** | ✅ | ❌ | ❌ | ❌ |

**El patrón se mantiene:** toda acción que modifica infraestructura del cliente o emite un juicio de confianza es exclusiva de `super_admin`.

---

## Flujo de autenticación

```
Usuario ingresa email + contraseña
        ↓
Backend valida credenciales (bcrypt)
        ↓
Genera JWT con { sub: email, role: string, exp: 24h }
        ↓
Frontend lee el rol del token
        ↓
  ┌─────────────────────────────────┐
  │ role = client → redirect /portal│
  │ role = admin/super_admin        │
  │           → redirect /dashboard │
  │ role = collaborator             │
  │           → redirect /dashboard │
  └─────────────────────────────────┘
```

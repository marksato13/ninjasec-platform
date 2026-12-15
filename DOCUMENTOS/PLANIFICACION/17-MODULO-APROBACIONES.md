# Módulo: Aprobaciones

**Ruta de Formación** · `/dashboard/formacion?tab=validar`. La dirección anterior `/dashboard/approvals` redirige a esta pestaña.
**Acceso** · `super_admin` y `admin` pueden revisar la bandeja. Solo `super_admin` consulta el contador conjunto.
**Backend:** transversal — `modules/skills`, `modules/certifications`, `modules/docs`

---

## ¿Qué es?

En **Formación → Validar** el equipo revisa las habilidades y certificaciones declaradas por los colaboradores. Los documentos de proyecto tienen su propio flujo en [Documentos y Recursos](19-MODULO-DOCUMENTOS.md).

Resuelve un problema concreto de confianza: si cualquiera puede escribir "tengo CCNA" en su perfil, el directorio de colaboradores deja de servir para asignar trabajo o para mostrárselo a un cliente.

---

## Qué se aprueba aquí

| Objeto | Tabla | Quién lo declara | Quién lo verifica |
|---|---|---|---|
| Habilidades | `user_skills` | El propio colaborador | `super_admin` |
| Certificaciones | `user_certifications` | El propio colaborador | `super_admin` o `admin` con permiso para validar certificaciones de colaboradores |
| Documentos de proyecto | `project_docs` | Colaborador o admin | `super_admin` |
| Tipos de documento | `doc_types` | — (catálogo) | `super_admin` |

---

## Estados de verificación

Skills y certificaciones comparten el mismo ciclo:

| Estado | Descripción |
|---|---|
| `pending` | Declarado, esperando verificación — **no se muestra como válido** |
| `approved` | Verificado; queda sellado con `verified_by` + `verified_at` |
| `rejected` | Rechazado por el verificador |

Documentos de proyecto (`project_docs`) usan su propio ciclo: `draft` → `active` → `archived`, más `verified_by` / `verified_at` y un flag `enabled` para ocultarlos sin borrarlos.

---

## Funcionalidades

### Contador de Formación (`17-P-01`)

El menú **Formación** y la pestaña **Validar** muestran el mismo total de habilidades y certificaciones en estado `pending` de la organización. Los documentos quedan fuera de esa suma.

- Solo `super_admin` consulta el total cuando el menú corresponde a su perfil y Formación está visible y habilitada.
- Un `admin` con escritura en Formación y `training.verify_certifications` puede validar certificaciones de colaboradores sin acceder al total, según [Accesos granulares](37-ACCESOS-GRANULARES.md).
- Con cero pendientes se conserva la etiqueta **Validar** y se oculta la cifra del menú. El lector de pantalla identifica ambos tipos de validación cuando hay pendientes.
- Al cambiar de perfil, durante la carga o si falla la consulta, se oculta la cifra anterior. Si falla el contador, la pestaña ofrece **Reintentar** y permite seguir revisando los registros.
- Al validar o rechazar una habilidad o certificación, el menú y la pestaña actualizan el total.

### Sello de verificación
Al aprobar, se graban `verified_by` (quién) y `verified_at` (cuándo). Ese par es la evidencia auditable y viaja al audit log.

### Filtro por proyecto
Los documentos se filtran por proyecto para revisar por lotes.

### Alta de tipos de documento
El catálogo de documentos admite tipos de documento con `scope` (`public` / `private` / `both`).

---

## Acciones disponibles

| Acción | super_admin | admin | collaborator | client |
|---|:---:|:---:|:---:|:---:|
| Ver bandeja de aprobaciones | ✅ | ✅ | ❌ | ❌ |
| Consultar el contador conjunto de Formación | ✅ | ❌ | ❌ | ❌ |
| Verificar habilidad | ✅ | ❌ | ❌ | ❌ |
| Verificar certificación | ✅ | Solo de colaboradores, con permiso y escritura en Formación | ❌ | ❌ |
| Verificar documento | ✅ | ❌ | ❌ | ❌ |
| Activar / desactivar documento | ✅ | ❌ | ❌ | ❌ |
| Crear tipo de documento | ✅ | ❌ | ❌ | ❌ |
| Declarar habilidad o certificación propia | ✅ | ✅ | ✅ | ❌ |

---

## Reglas de negocio

1. **Nadie se auto-verifica.** Cada decisión queda registrada con su autor y exige los permisos del objeto revisado.
2. Una skill o certificación en `pending` **no cuenta** para el directorio de colaboradores ni para lo que ve el cliente.
3. `verified_by` y `verified_at` son inseparables — se graban juntos o no se graban.
4. Los documentos se **desactivan** (`enabled = false`), no se borran: el histórico del proyecto se conserva.
5. Toda verificación deja huella en el audit log ([[16-MODULO-AUDITORIA]]).
6. Al consultar una certificación aprobada cuya vigencia terminó, `effective_status` devuelve `expired` y `is_expired` devuelve `true`. Se conserva el estado histórico. El aviso antes de vencer se detalla en [18-P-03](../IMPLEMENTACION/18-MODULO-ALERTAS.md).

---

## Conexión con otros módulos

- **10 — Colaboradores:** consume las skills y certificaciones ya aprobadas
- **12 — Proyectos:** los documentos aprobados cuelgan de un proyecto
- **19 — Documentos y Recursos:** publica al cliente solo lo verificado y activo
- **16 — Auditoría:** recibe la evidencia de cada verificación

## Aprobación en lote · 17-P-03

Formación → Validar permite seleccionar hasta 20 solicitudes pendientes, confirmar una vez, seguir el avance y reintentar únicamente los fallos transitorios. Se excluyen las propias y se respeta el alcance de quien revisa.

El superadministrador valida habilidades y certificaciones. Un administrador con escritura y la capacidad de verificación solo puede validar certificados de colaboradores. Cada solicitud se resuelve y audita por separado. `only_if_pending` activa la protección ante decisiones previas. El servidor bloquea la fila durante la operación y responde 409 si ya se resolvió. Cancelar antes de confirmar conserva las solicitudes. Un error parcial conserva los resultados previos. El rechazo sigue siendo individual y exige motivo.

## Aviso de resolución · 17-P-06

La campana del titular muestra el resultado más reciente de cada habilidad o certificación durante siete días desde su validación. Es un aviso informativo derivado del registro, sin correo ni estado de lectura persistente. El motivo se consulta en Formación. Se retira al volver a pendiente, caducar la ventana o perder el acceso. No aparece al filtrar por cliente ni en los avisos del equipo.

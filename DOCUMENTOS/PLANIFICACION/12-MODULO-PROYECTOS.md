# Módulo: Proyectos

**Ruta:** `/dashboard/projects`
**Acceso:** `super_admin`, `admin` (según permisos) | `collaborator` (asignados)

---

## Estado de las asignaciones de GitHub

En Mis tareas y el Centro de mando, un issue abierto con la etiqueta configurada se muestra «En curso». El resto sigue «Pendiente». Un cierre prevalece sobre cualquier etiqueta. El hito avanza por cierres y conserva los ajustes manuales. Ver la [plantilla](../../PY-MK/plantillas-repo/README.md#mis-tareas).

## ¿Qué es?

Pipeline de proyectos activos y en planificación. Gestiona los proyectos de implementación, configuración y consultoría que Ninja Tech ejecuta para sus clientes.

---

## Estados de proyecto

| Estado | Color | Descripción |
|--------|-------|-------------|
| `planning` | Principal del tema | En planificación |
| `active` | 🟢 Verde | En ejecución |
| `paused` | 🟡 Amarillo | En pausa |
| `completed` | ⚫ Gris | Completado |

Los valores coinciden con `ProjectStatus` y con el selector del listado desde #183. Se retiraron `on_hold` y `cancelled`.

---

## Tipos de proyecto

| Tipo | Descripción |
|------|-------------|
| `implementation` | Implementación de solución nueva |
| `consulting` | Consultoría técnica |
| `audit` | Auditoría de seguridad |
| `support` | Proyecto de soporte continuo |
| `training` | Capacitación al equipo del cliente |

---

## Información de un proyecto

- **Nombre** del proyecto
- **Cliente** asociado
- **Tipo** y **área**
- **Estado** actual
- **Fechas:** inicio estimado / inicio real / fin estimado / fin real
- **Equipo asignado** (colaboradores)
- **Presupuesto** (referencial)
- **Descripción** y objetivos

---

## Vistas disponibles

### Vista Cards (pipeline)
- Cards agrupadas por estado
- Borde con color de estado
- Nombre, cliente y fechas clave
- Badge de estado

### Vista Tabla
- Filas compactas con todos los campos
- Acciones inline

---

## Filtros disponibles

- Por estado
- Por tipo de proyecto
- Por cliente
- Por área

---

## Acciones disponibles

| Acción | super_admin | admin | collaborator |
|--------|:-----------:|:-----:|:------------:|
| Ver todos los proyectos | ✅ | ✅ | Solo asignados |
| Crear proyecto | ✅ | ✅ | ❌ |
| Editar proyecto | ✅ | ✅ | ❌ |
| Actualizar estado del proyecto | ✅ | ✅ | ❌ |
| Asignar equipo | ✅ | ✅ | ❌ |
| Eliminar proyecto | ✅ | ❌ | ❌ |

---

## Datos técnicos

- Endpoint: `GET /api/v1/projects`
- Crear: `POST /api/v1/projects`
- Actualizar: `PUT /api/v1/projects/{id}`

## 12-P-10 · Estado de requisitos en el Centro de mando

- El equipo puede consultar el estado de la versión más reciente de requisitos y abrir la pestaña Requisitos desde el Centro de mando.
- Si hay una aprobación de una versión anterior, se muestra como histórica. Una versión posterior conserva su propio estado.
- La vista de cliente y su previsualización excluyen el resumen interno. Se respetan los permisos vigentes de consulta del proyecto.
- Un administrador puede indicar la etapa hasta la que se puede avanzar y seleccionar una cuenta activa del cliente del proyecto como representante. La aprobación se emite en el portal sobre la versión enviada, con actor, fecha y auditoría.
- Mientras falte una aprobación de la versión vigente, el Plan y el seguimiento manual impiden avanzar más allá de la etapa configurada. Una versión nueva o un cambio de representante vuelve a exigir aprobación, sin revertir fases ya ejecutadas. Los cierres de GitHub actualizan el avance técnico.
- Los proyectos existentes conservan su comportamiento hasta que se configure una etapa. Confirma la designación con el cliente antes de aplicarla al proyecto piloto.

## 12-P-11 · Equipos reutilizables

- Admin y Super Admin pueden guardar un conjunto de personas visibles de su organización y elegirlo desde el equipo de un proyecto. «Agregar persona» conserva su flujo individual.
- Antes de confirmar, la vista distingue quién se puede agregar, quién ya está y quién no está disponible. Cada alta exige selección explícita y los permisos vigentes de gestión del proyecto y asignación de esa persona. El catálogo por sí solo no concede acceso a proyectos.
- La confirmación revalida la vista en PostgreSQL. Si la vista cambió o hay duplicados históricos, devuelve un conflicto y no aplica el lote. Conserva los atributos de las membresías existentes. Repetir exactamente la misma solicitud devuelve el resultado previo.
- Las altas por equipo, las individuales, la eliminación de membresías y la conversión a un proyecto existente coordinan las escrituras mediante el mismo bloqueo de proyecto. El catálogo guarda una selección reutilizable. Crearlo no altera ninguna membresía de proyecto.

## 12-P-12 · Casos editoriales destacados

Seleccionar exclusivamente casos editoriales con autorización documentada y slug canónico. No publicar proyectos internos, identificadores privados ni contenido por cambiar una bandera interna.

La primera entrega resuelve los slugs contra el catálogo editorial público de /proyectos y mantiene una selección ordenada en código, separada de la elegibilidad del catálogo. Cada selección requiere una referencia a una decisión documentada, que no se muestra ni debe contener datos personales. Retirar la selección o deshabilitar el caso editorial lo excluye de portada. Las entradas en preparación quedan excluidas. El detalle conserva el ancla canónica y muestra el nivel de evidencia existente.

## 12-P-14 · Buzón por proyecto

El cliente escribe desde el seguimiento de su proyecto y el equipo con
acceso responde en el mismo hilo. El buzón respeta la organización, la
pertenencia del cliente y la membresía del equipo del seguimiento.

El equipo puede crear una tarea asignada a quien la crea. El mensaje
conserva el identificador de la tarea y los reintentos devuelven el mismo
identificador mientras la tarea exista. La tarea queda vinculada al
proyecto y a su fase actual. Telegram queda pendiente.

## 12-P-15 · Alianzas por proyecto

Una organización registra empresas aliadas y asigna usuarios por contrato y
proyecto. El rol externo inicia sesión y aterriza en Mis alianzas. Sus
contratos no requieren pertenencia al equipo interno. Cada aliado ve sus
entregas privadas, las compartidas de sus proyectos y sus liquidaciones.
El cliente ve entregas compartidas de su propio proyecto. Las liquidaciones
son registros internos e importes pactados; el módulo no ordena transferencias.
El acuerdo marco, los criterios de aceptación y los ajustes quedan para
entregas posteriores.

## 12-P-21 · Seguimiento de un proyecto con acceso de equipo

Una persona puede pasar de una idea al centro de proyecto con un repositorio de GitHub y un resumen para administradores de su línea. Al restringir el detalle se asigna inicialmente solo a quien convierte la idea. La pertenencia al equipo determina quién puede abrir el detalle dentro de los permisos existentes. El superadministrador conserva el control de visibilidad de su organización. Los proyectos existentes mantienen la visibilidad anterior hasta que se elija restringirlos. El acceso de clientes y aliados depende de su propia relación con el proyecto.

El seguimiento administrativo presenta el último recuento completo de GitHub por etapa sin cambiar datos por abrir una vista. La edición manual prevalece. Ante datos parciales se identifica el problema y se mantiene la última lectura íntegra o el valor guardado. El equipo puede acordar una revisión desde el buzón indicando hora de Lima, duración y lugar o canal. El cliente puede guardar la cita en su calendario sin conceder acceso a cuentas externas.

## 12-P-22 · Entrar a Alianzas e Inbox desde la ficha

El equipo con acceso al proyecto debe poder abrir directamente el buzón y volver al resumen. Quien administra la participación de aliados también debe poder abrir Alianzas. El enlace debe conservar el destino al recargar. La ficha restringida a un resumen no ofrece estos accesos. Las rutas siguen validando los permisos existentes.

En proyectos sin cliente, el equipo debe poder distinguir el destinatario actual y saber que un cliente vinculado en el futuro podrá ver el historial. El aviso de reunión pertenece al proyecto y no envía invitaciones a otros servicios.

## 12-P-18 · GitHub del equipo · 2026-12-14

En **Proyectos → Centro de mando → GitHub del equipo**, los administradores que gestionan el proyecto pueden consultar responsables, estado, hito, repositorio, rama y dependencias. El acceso de solo resumen no habilita esta consulta. Se comprueba la concesión de la cuenta del administrador, la colaboración en GitHub y la habilitación del repositorio. Los repositorios que no se pueden leer se cuentan por separado. «Mis tareas» mantiene su alcance personal. La gestión de tareas internas se realiza en la vista del equipo de Mis tareas.

## Comercial · 12-P-23

Buscar por título, problema, servicio o tecnología. Preservar vínculos ocultos y validar permisos de destino antes de crear proyectos. Ver [perfiles y criterios de aceptación](COMERCIAL.md).

## 12-P-24 · Finanzas de Alianzas

En **Proyectos → Centro de mando → Alianzas**, el equipo puede registrar aliados, asignar personas y gestionar entregas con los permisos habituales del proyecto. La gestión de esas actividades no concede por sí sola acceso a importes, costos ni repartos.

- Para consultar las finanzas del proyecto, un administrador necesita `projects.alliance_finances` y `projects.view_budget`, además del acceso al proyecto. El primer permiso se concede por defecto a los administradores y puede revocarse por persona en [Accesos](37-ACCESOS-GRANULARES.md). Retirar cualquiera de los dos impide consultar y registrar movimientos financieros.
- El servidor indica el acceso efectivo con `can_view_finances` en `GET /alliances/projects/{project_id}`. Sin autorización devuelve `settlements` vacío y rechaza el acceso al reparto, el registro de liquidaciones y la creación o confirmación de acuerdos.
- Para el equipo autorizado, **Finanzas** empieza cerrado. Las liquidaciones autorizadas llegan con el detalle y el reparto se consulta al abrir el panel. Registrar una liquidación o gestionar acuerdos requiere además permiso de escritura y gestión del proyecto.
- Una persona con asignación contractual solo accede a los registros que le corresponden. El aliado conserva su historial de liquidaciones y sus repartos confirmados a la vista. El cliente solo ve los títulos de las entregas compartidas.
- Si falta la señal de acceso o falla la actualización del detalle, la vista oculta los importes anteriores. Cambiar de perfil o proyecto no debe mostrar registros de la consulta anterior.

Las liquidaciones y los acuerdos son registros internos. No se ordenan transferencias ni se alteran los hitos de pago del cliente.

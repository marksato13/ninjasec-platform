# Tareas del equipo y del cliente

## Dónde trabaja cada persona

| Perfil | Entrada | Alcance |
| --- | --- | --- |
| Administración | `/dashboard/mis-tareas` | Alterna entre sus tareas y las del equipo. Crea y asigna tareas internas en proyectos de su organización. |
| Carnalito | `/dashboard/mis-tareas` | Ve las tareas internas asignadas a su cuenta y cambia solo su estado. |
| Cliente | `/portal/projects/[projectId]` | Consulta tareas del proyecto de su cliente en lista o tablero, en modo lectura. |
| Aliado | Portal de Alianzas | Consulta sus entregas por acuerdo. El acceso de aliado no habilita Mis tareas. |

## Seguir el trabajo

1. Abre el proyecto y asigna una tarea a una persona habilitada. Comprueba el número de usuario si hay homónimos.
2. La persona asignada abre Mis tareas, filtra el proyecto y actualiza el estado de la tarea interna. El cambio de estado de una tarea no cambia el estado del proyecto.
3. Para leer issues de GitHub, el repositorio debe estar habilitado y el usuario necesita identidad vinculada y acceso concedido. [Configuración del repositorio](../../PY-MK/plantillas-repo/README.md#mis-tareas).
4. Comprueba repositorio, número, hito y rama cuando existan. Un mismo número en otro repositorio identifica otro issue. La lectura parcial debe advertirse y conservar los datos válidos de la consulta anterior dentro del mismo alcance.
5. El cliente ve el avance y las tareas internas de su proyecto. Las asignaciones personales de GitHub quedan en el área interna.

## Contrato y pruebas

- `GET /project-tasks/` lista tareas internas según perfil. Solo administración crea y edita los campos generales. `PATCH /project-tasks/{task_id}/status` permite al responsable cambiar su estado.
- `GET /project-tasks/github` lee asignaciones de la identidad vinculada a la cuenta. La vista de equipo de tareas internas no amplía esa lectura.
- La prueba mínima usa dos organizaciones, dos personas y dos repositorios con el mismo número de issue. Verificar visibilidad, denegación fuera de alcance, navegación por teclado y recuperación ante un fallo de GitHub.

[Implementación y deuda de vínculos](../IMPLEMENTACION/22-MODULO-TAREAS-PORTAL.md) · [Proyectos](12-MODULO-PROYECTOS.md)

## 22-P-06 · Tarea y evidencia · 2026-12-14

Se puede relacionar una incidencia al proyecto de su mismo cliente desde Tickets. Los cambios aprobados conservan el proyecto de la conversión y las nuevas tareas generadas enlazan su ticket. Desde Mis tareas, administración puede crear o editar una tarea, asignarla y elegir un ticket o su hallazgo del proyecto, o dejarla sin vínculo. En el sentido inverso, el ticket o hallazgo permite abrir la tarea. Cada lectura vuelve a comprobar proyecto, organización, cliente y permisos del módulo de origen. La consulta de tareas del cliente no muestra el vínculo interno.

La revisión `20261221_11` agrega referencias opcionales, sin inventar asociaciones históricas. Se mantiene el acceso personal del colaborador y la comprobación de membresía al cambiar la asignación desde el selector.

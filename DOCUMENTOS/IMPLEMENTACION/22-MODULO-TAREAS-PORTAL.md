# Implementación — Módulo Tareas del Portal

> Basado en: `PLANIFICACION/22-MODULO-TAREAS-PORTAL.md`
> Documentado retroactivamente: 2026-08-05 (módulo ya construido)

---

## Checklist de implementación

### Vistas vigentes

| Vista | Evidencia |
| --- | --- |
| Trabajo interno y GitHub | `(admin)/dashboard/mis-tareas/page.tsx` filtra por responsable y distingue las asignaciones externas. |
| Seguimiento del cliente | `(portal)/portal/projects/[projectId]` muestra tareas y progreso. El tablero es de lectura. |
| Alcance y cambios | `modules/projects/routers/tasks.py` separa la creación y edición administrativa del cambio de estado de una tarea asignada. |
| Estado vacío y errores | Las pruebas de 22-P-07 y 22-P-08 documentan el perfil, la selección y las respuestas parciales. |

Consultar la [matriz de acceso y los criterios](../PLANIFICACION/22-MODULO-TAREAS-PORTAL.md).

## Pendientes detectados

| # | Pendiente | Prioridad | Detalle |
|---|-----------|-----------|---------|
| ~~22-P-01~~ | ~~**Tareas reales, no solo proyectos**~~ | — | ✅ **Resuelto 2026-08-09**: tabla `project_tasks` (migración `20260809_01`), modelo `ProjectTask`, CRUD en `modules/projects/routers/tasks.py` (`POST`/`GET`/`PUT`/`DELETE /project-tasks`). Alcance deliberadamente mínimo (sin `priority`, `due_date`, `finding_id` ni `ticket_id` de la propuesta original — el issue #14 los excluyó explícitamente: "no implementar dependencias entre tareas, subtareas ni tablero kanban"). Validado con `tests/test_project_tasks.py`: colaborador ve solo sus tareas, aislamiento entre organizaciones, cliente ve tareas de sus proyectos (no de otros clientes), solo admin/super_admin crea/edita/borra |
| ~~22-P-02~~ | ~~Detalle del proyecto desde el portal~~ | ✅ **Implementado** | El listado renderiza tarjetas que enlazan a `/portal/projects/[projectId]`, incluso si el resumen no carga (`PY-MK/frontend/src/app/(portal)/portal/projects/page.tsx:53-61`; `PY-MK/frontend/src/components/portal/proyecto-resumen.tsx:19-51`). La ficha monta el seguimiento en modo cliente (`PY-MK/frontend/src/app/(portal)/portal/projects/[projectId]/page.tsx:15-35`). Commit `58a50c7`; pruebas de alcance de la API en `PY-MK/backend/tests/test_seguimiento.py:189-193` y build en `.github/workflows/ci.yml:57-88`. |
| ~~22-P-03~~ | ~~Vista Kanban~~ | — | ✅ En `/portal/projects/[projectId]`, `project-tasks.tsx` ofrece Lista / Tablero de solo lectura con `GET /project-tasks/?project_id=…`. El tablero imita las columnas con contador del backoffice y `project-tasks.module.css` las apila en espacios estrechos. Verificación desde `PY-MK/frontend`: `tsc --noEmit` y ESLint sobre `src/app/(portal)/portal/projects` y `src/lib/query-keys.ts` con `--max-warnings=0`, ambos con salida vacía y código 0. |
| ~~22-P-04~~ | ~~Indicador de progreso~~ | ✅ **Implementado** | `GET /tracking/projects/{id}` devuelve `progress_percent` (`PY-MK/backend/app/modules/tracking/router.py:265-269`). **Decisión (Mark, 2026-12-02):** si el proyecto tiene etapas propias, el avance pondera cada etapa por su peso; si no, cuenta tareas hechas sobre el total. Se mantiene la ponderación de `7b8c73c` (#271) porque una etapa larga con pocas tareas no debe contar igual que una corta |
| ~~22-P-06~~ | Vincular un hallazgo o ticket a la tarea | ✅ | Navegación de ida y vuelta por referencia autorizada. |
| ~~22-P-07~~ | Crear tareas propias y asignar a colaboradores desde «Mis tareas» | ✅ Implementado | El administrador elige el proyecto y el responsable del equipo en «Nueva tarea». La vista inicial cuenta solo las asignadas al usuario y permite consultar todas como administrador. Usa el POST existente de `project-tasks`. |
| ~~22-P-08~~ | ~~Issues propios de GitHub en Mis tareas~~ | ✅ Implementado | Véanse las pruebas por proyecto, hito, repositorio y cuenta más abajo. |

### 22-P-07 · Verificar el responsable al crear una tarea · 2026-12-13

- [x] Distinguir homónimos por número de usuario, evitar filas duplicadas y mostrar una etiqueta sin correos si no hay nombre. El responsable también se distingue en «Todas las tareas internas» y al confirmar.
- [x] Si el responsable desaparece, solicitar una elección explícita, sin asignar la tarea a otra persona. Bloquear delegaciones mientras el equipo se actualiza o hay un error. Mantener la autoasignación.
- [x] Volver a leer el equipo antes de delegar. Enviar la membresía vigente como `expected_member_id` junto al identificador de usuario. La API valida proyecto, usuario, rol y actividad con bloqueo de fila dentro de la transacción. Un vínculo inválido devuelve 404. Se registra `project_task.created` junto con la creación.
- [x] El campo opcional sirve como precondición para quien selecciona a un miembro. Los clientes existentes y la autoasignación conservan su contrato. No se amplían permisos.

❌ Antes, el selector podía mostrar la autoasignación y enviar un identificador ya retirado. La API tampoco comprobaba la membresía esperada. Evidencia local de la regresión.

```text
390 removed fetches 2 visible ['25', 'Asignarme la tarea'] alert [] enabled True createProjectTask [[7, 42]] net 0
FAILED tests/test_project_tasks.py::test_al_delegar_se_verifica_la_membresia_justo_al_guardar
E   assert 201 == 404
================ 1 failed, 6 deselected, 2 warnings in 10.80s =================
PYTEST_EXIT=1
```

✅ En Python 3.12 con las dependencias del repositorio y SQLite temporal pasaron las pruebas de tareas, buzón y subtareas. Se probaron el envío del formulario y la comprobación del equipo en Node y en Chrome con datos ficticios. En Chrome se simularon las respuestas de la API.

```text
======================= 13 passed, 2 warnings in 13.72s =======================
PYTEST_EXIT=0
✔ si el responsable deja el equipo no se crea la tarea para su homónimo ni para el administrador (1456.4152ms)
✔ si falla la verificación del equipo se conserva el diálogo sin enviar la tarea (174.0485ms)
✔ verifica el equipo y crea una sola tarea para el colaborador seleccionado (142.6747ms)
✔ al asignarse la tarea el administrador no necesita volver a consultar el equipo (88.9788ms)
ℹ tests 60
ℹ pass 60
ℹ fail 0
ℹ skipped 0
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
390 unchanged GET 2 POST [{'project_id': 7, 'assigned_user_id': 42, 'expected_member_id': 242}] has_member_id True closed 1 notice ok net 0
1440 renewed GET 2 POST [{'project_id': 7, 'assigned_user_id': 42, 'expected_member_id': 744}] has_member_id True closed 1 notice ok net 0
1440 conflict retained project=true title=true description=true assignee=true retry [[42, 744], [41, 241]] net 0
PASS 10/10
CHROME_EXIT=0
```

⏭️ Sin escrituras en entornos reales. SQLite permite verificar el rechazo de una relación que dejó de ser válida, pero no reproduce el bloqueo concurrente de PostgreSQL.

### 22-P-07 · Verificación complementaria de concurrencia · 2026-12-13

- [x] Reincorporación antes de enviar. El formulario conserva la identidad del usuario 38 y utiliza la nueva relación 738 en vez de la anterior 138.
- [x] Cambio durante el envío. En PostgreSQL 16.16 temporal, una transacción trasladó la relación original a otro proyecto y añadió una relación nueva para el mismo usuario. En paralelo, la API de este borrador recibió un POST con la relación inicial. Se comprobó con `pg_blocking_pids` que la segunda sesión esperaba a la primera antes de probar la confirmación y la reversión.
- [x] Al confirmar el cambio se rechazó la relación obsoleta y se aceptó el reintento con la nueva. En otro proyecto, al revertir el cambio siguió siendo válida la relación anterior. Los recuentos son acumulados para los dos casos.

❌ El primer intento en Windows no pudo iniciar la prueba con entrada estándar. En el segundo, la espera del proceso de arranque excedió el plazo. Se cerró la instancia de prueba y se repitió con entrada en memoria y salida independiente.

```text
initdb: error: could not open file "-" for reading: No such file or directory
PG_TEST_EXIT=1
```

✅ API real del commit 6246e30 con FastAPI TestClient, identidad de prueba y dos sesiones de base de datos independientes. Se normalizó la tilde de «auditorías» en la transcripción de consola.

```text
PostgreSQL 16.16
COMMIT bloqueo comprobado | ID inicial HTTP 404 | tareas y auditorías (0, 0)
ID nuevo HTTP 201 | tareas y auditorías (1, 1)
ROLLBACK bloqueo comprobado | ID inicial HTTP 201 | tareas y auditorías (2, 2)
PG_CONCURRENCIA_OK
POSTGRES_DETENIDO
PG_TEST_EXIT=0
```

✅ Node, ESLint sobre la prueba y TypeScript en la rama del formulario.

```text
✔ si el colaborador regresa al equipo se envía su nueva membresía al delegar (46.1522ms)
ℹ tests 61
ℹ suites 0
ℹ pass 61
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2785.3961
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
```

⏭️ La prueba excluye el inicio de sesión y el despliegue. Toda la información de prueba era ficticia. La base temporal solo escuchó en la interfaz local.

### 22-P-07 y 22-P-03 · Distinguir tareas con títulos iguales · 2026-12-13

- [x] Mostrar la misma referencia «Tarea #123» del buzón junto al título en «Mis tareas», Lista y Tablero. Distinguir también por número los selectores de estado al navegar con teclado.
- [x] Comprobar con dos tareas del mismo proyecto, título, estado y responsable que solo se modifica la segunda. Se usa el identificador que ya viene en cada tarea. El portal conserva el modo de solo lectura.

❌ Falló la reproducción sobre `2146252` cargando las vistas anteriores en memoria. Extracto de `tests/task-reference.mjs`.

```text
ℹ tests 2
ℹ suites 0
ℹ pass 0
ℹ fail 2

AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
+ actual - expected

+ null
- [
-   'Tarea #123 Entrega del buzón',
-   'Tarea #124 Entrega del buzón'
- ]
```

✅ Pasaron las pruebas de esta rama desde `PY-MK/frontend` con `node --test tests/*.mjs`, ESLint de los tres archivos modificados en el frontend y `tsc --noEmit`. En Chromium 159 se revisó el árbol de accesibilidad de los componentes reales y se hizo el recorrido con datos sintéticos sin red. Extractos de los resultados con títulos de 17 y 160 caracteres.

```text
ℹ tests 32
ℹ suites 0
ℹ pass 32
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3227.9324
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
Accesibilidad de los selectores: ['- combobox "Estado de la tarea 123, Entrega del buzón":', '- combobox "Estado de la tarea 124, Entrega del buzón":']
Lista accesible: - listitem:   - text: "Tarea #123"   - strong: Entrega del buzón   - text: "Estado: Pendientes"
Tablero accesible: - listitem:   - text: "Tarea #124"   - strong: Entrega del buzón
390 px | 160 caracteres | Tab, Mayús+Tab, Fin y Enter | #123 pending | #124 done | PATCH [['/project-tasks/124/status', 'done']] | Lista y Tablero OK | desborde [{'document': 0, 'items': 0}, {'document': 0, 'items': 0}, {'document': 0, 'items': 0}] | red 0
1440 px | 17 caracteres | Tab, Mayús+Tab, Fin y Enter | #123 pending | #124 done | PATCH [['/project-tasks/124/status', 'done']] | Lista y Tablero OK | desborde [{'document': 0, 'items': 0}, {'document': 0, 'items': 0}, {'document': 0, 'items': 0}] | red 0
```

⏭️ No se ejecutaron NVDA ni este recorrido en una sesión real. La validación local se limitó a los componentes y a la accesibilidad expuesta al navegador.

### Evidencia histórica de la creación y asignación

Verificación local de 22-P-07, desde `PY-MK/frontend`:

| Puerta | Resultado |
|---|---|
| `node node_modules/typescript/bin/tsc --noEmit -p .` | Pasó, código 0, salida vacía. |
| `node node_modules/eslint/bin/eslint.js "src/app/(admin)/dashboard/mis-tareas/" --max-warnings=0` | Pasó, código 0, salida vacía. |
| Prueba funcional en un navegador | No se ejecutó localmente. Este worktree carece de un stack de pruebas activo. |

---

### 22-P-04 · Refrescar el seguimiento al cambiar el estado · 2026-12-13

- [x] Al completar o reabrir una tarea interna en «Mis tareas», actualizar el contador de Seguimiento y la lista y el tablero del proyecto en la misma sesión sin esperar al próximo sondeo. Usar el proyecto devuelto por la API. Conservar las consultas de otros proyectos y los issues de GitHub. Ante un rechazo, mantener el estado anterior y permitir reintentar.
- Alcance del cambio en `dashboard/mis-tareas/page.tsx` y la regresión en `PY-MK/frontend/tests/task-status.mjs`. Se mantiene el cálculo ponderado del servidor.

❌ Falló en la base `2146252` al reproducir el problema con las tres pruebas nuevas y el recorrido de cierre en Chromium.

```text
ℹ tests 3
ℹ pass 0
ℹ fail 3
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
0 !== 1
1 !== 0
false !== true
BEFORE_EXIT=1
DEFECTO 2146252 | 1440 px | éxito | 0/1 in_progress → 0/1 in_progress | GET seguimiento 1 | GitHub 1 | documentos 1 | externas 0 | 749 ms
```

✅ Pasó con el cambio. Desde `PY-MK/frontend`, `node --test tests/*.mjs`, ESLint de ambos archivos con `--max-warnings 0` y `tsc --noEmit`. Chromium usó componentes reales con navegación y respuestas HTTP simuladas en una sola sesión.

```text
ℹ tests 33
ℹ suites 0
ℹ pass 33
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1758.9744
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
PASÓ 22-P-04 | 1440 px | éxito | 0/1 in_progress → 1/1 done → 0/1 in_progress | GET seguimiento 3 | GitHub 1 | documentos 1 | externas 0 | 766 ms
PASÓ 22-P-04 | 390 px | éxito | 0/1 in_progress → 1/1 done → 0/1 in_progress | GET seguimiento 3 | GitHub 1 | documentos 1 | externas 0 | 688 ms
PASÓ 22-P-04 | 390 px | 503 + reintento | 0/1 in_progress → 0/1 in_progress → 1/1 done → 0/1 in_progress | GET seguimiento 3 | GitHub 1 | documentos 1 | externas 0 | 977 ms
Servidor cerrado: True
```

⏭️ No se ejecutó este recorrido con sesiones autenticadas en un servidor real ni entre navegadores. La regresión aísla el comportamiento de la caché del cliente. Producción permanece en pausa.

### 22-P-04 · Identificar las tareas en curso en «Ahora» · 2026-12-13

- [x] Mantener la misma referencia de «Mis tareas», Lista y Tablero en las vistas de cliente y equipo de Seguimiento. Usar el identificador de la tarea en curso que ya se recibe en `now[].task_id`.
- [x] Verificar que dos tareas del mismo título y responsable conserven su número al reordenar la lista o cambiar el estado de una. La API solo proporciona títulos en `next_up`. «Lo próximo» los sigue mostrando sin inferir identificadores.

❌ La regresión nueva falló con el componente de `24183d5` al renderizar la sección con dos tareas del mismo título y responsable.

```text
✖ Ahora distingue las tareas en curso con el mismo título y responsable (282.7989ms)
ℹ pass 2
ℹ fail 1
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
ANTES_EXIT=1
```

✅ Con el ajuste pasaron `node --test "tests/*.mjs"`, ESLint con `--max-warnings 0` sobre los dos archivos y `tsc --noEmit`. Se usó una copia temporal del frontend con las dependencias instaladas de la misma versión. Chromium comprobó los dos modos, los casos de título repetido de 17 o 160 caracteres y la lista vacía a 320, 390 y 1440 px. Extracto de la ejecución.

```text
✔ Ahora distingue las tareas en curso con el mismo título y responsable (208.3082ms)
ℹ tests 36
ℹ suites 0
ℹ pass 36
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3151.8537
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
cliente | 320/390/1440 | 17 caracteres | #123 y #124 → #124 y #123 → #123 → #123 y #124 | Lo próximo sin ID | desborde Ahora/documento [[0, 0], [0, 0], [0, 0]] | red 0
equipo | 320/390/1440 | 160 caracteres | #123 y #124 → #124 y #123 → #123 → #123 y #124 | Lo próximo sin ID | desborde Ahora/documento [[0, 0], [0, 0], [0, 0]] | red 0
cliente | 320/390/1440 | vacío OK | Lo próximo sin ID | desborde Ahora/documento [[0, 0], [0, 0], [0, 0]] | red 0
```

⏭️ No se hicieron cambios de estado en el servidor. Se probaron el árbol accesible de Chromium y las respuestas simuladas para aislar el componente. No se ejecutó NVDA.

### 22-P-04 y 22-P-02 · Identificar las próximas tareas · 2026-12-13

- [x] «Lo próximo» y «Lo que sigue» muestran el número real de tarea incluso si los títulos coinciden. El resumen usa la primera del detalle.
- [x] La API selecciona hasta tres pendientes de la fase actual o sin fase por ID ascendente. Deriva `next_tasks` y `next_up` de esa única selección y conserva las consultas y permisos de Seguimiento.
- [x] Una respuesta anterior muestra los títulos disponibles. Una lista estructurada vacía prevalece aunque queden títulos antiguos. Al iniciar una tarea, su número pasa a «Ahora» y entra la siguiente pendiente.

❌ Antes del ajuste, la nueva regresión de la API reprodujo el problema en SQLite desechable con Python 3.12 y las dependencias del proyecto. El Python global tenía otra versión de FastAPI y no pudo cargar la suite.

```text
E   AssertionError: Status code 204 must not have a response body
PYTEST_EXIT=4
E   KeyError: 'next_tasks'
FAILED tests/test_seguimiento.py::test_proximas_distinguen_titulos_repetidos_y_conservan_la_lista_anterior
================ 1 failed, 30 deselected, 2 warnings in 6.86s =================
PYTEST_EXIT=1
```

✅ Después del ajuste pasaron `pytest -q tests/test_seguimiento.py`, `node --test "tests/*.mjs"`, ESLint sobre los archivos de frontend modificados y `tsc --noEmit`. Se usó una copia aislada con las dependencias locales de frontend.

```text
======================= 31 passed, 4 warnings in 44.33s =======================
PYTEST_EXIT=0
✔ Ahora distingue las tareas en curso con el mismo título y responsable (170.4446ms)
✔ Lo próximo respeta el orden de títulos repetidos y el resumen muestra solo el primero (231.3461ms)
✔ una lista de próximas tareas vacía descarta los títulos anteriores en ambas vistas (121.5646ms)
ℹ tests 39
ℹ pass 39
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
```

✅ Chromium con los componentes reales, datos sintéticos, un enlace HTML para simular Next y 84 combinaciones de rol, longitud, respuesta y ancho.

```text
Chromium 159.0.8154.6
Resumen: - term: Lo que sigue - definition: "Tarea #721 · Entrega del buzón"
cliente | 17 caracteres | 320/390/1440 | anterior sin ID → #721,#43 → #43,#721 → #721 → vacío → anterior sin ID | resumen + detalle OK | desborde px [0, 0, 0] | lecturas 7 | red 0
cliente | 160 caracteres | 320/390/1440 | anterior sin ID → #721,#43 → #43,#721 → #721 → vacío → anterior sin ID | resumen + detalle OK | desborde px [0, 0, 0] | lecturas 7 | red 0
equipo | 17 caracteres | 320/390/1440 | anterior sin ID → #721,#43 → #43,#721 → #721 → vacío → anterior sin ID | detalle OK | desborde px [0, 0, 0] | lecturas 7 | red 0
equipo | 160 caracteres | 320/390/1440 | anterior sin ID → #721,#43 → #43,#721 → #721 → vacío → anterior sin ID | detalle OK | desborde px [0, 0, 0] | lecturas 7 | red 0
```

⏭️ No se ejecutó el flujo local contra una cuenta real ni se desplegó. Las pruebas locales aíslan la API y la interfaz. El control del conjunto completo corresponde al CI del PR.

## 22-P-08 · Issues propios de GitHub en «Mis tareas»

La lista de GitHub es independiente de las tareas internas y de los porcentajes
de avance por hitos. En un repositorio vinculado, el manifiesto activa la vista:

```json
{
  "tareas": {
    "habilitadas": true,
    "ramas": { "44": "feature/44-sincronizacion-tareas" }
  }
}
```

El mapa de ramas es opcional y declara el vínculo por número de issue. La rama
no se crea automáticamente. El servidor solo devuelve issues asignados a la
cuenta GitHub del usuario con un pedido de acceso concedido en ese repositorio
y con acceso confirmado por GitHub en la consulta actual. Se exige pertenencia
al proyecto para colaboradores. El portal cliente queda fuera. Los cambios de
estado de las tareas internas conservan su flujo; los issues se editan en GitHub.

Verificación backend en el worktree: `25 passed, 1 warning in 6.00s`
(`tests/test_sincronizar_github.py` y `tests/test_project_tasks.py`). La advertencia
corresponde al nombre de una constante HTTP deprecada en la sincronización de hitos.

### 22-P-08 y 12-P-19 · Hitos separados por proyecto · 2026-12-13

- [x] Agrupar los issues personales por identificador de proyecto y luego por hito. Dos proyectos homónimos muestran sus propios recuentos. Los repositorios de un mismo proyecto se agrupan y mantienen el orden de sus subtareas.
- [x] Ofrecer un selector de proyecto cuando haya más de uno. Combinarlo con estado, repositorio y vínculos sin cambiar las tareas internas. Si desaparece una opción, descartar su filtro.
- [x] Frontend Design. El nombre y número de proyecto encabezan cada recuento. Se conserva la referencia junto a la rama para listas largas y se usa el mismo singular de subtareas que en el Centro de mando.

❌ Antes del cambio, dos proyectos con el mismo hito y un issue cada uno se mezclaban. Una primera versión quitaba la referencia de proyecto junto a la rama. La prueba de regresión permitió restituirla.

```text
Antes | hitos 1 [ [ 'Entrega', 1, 2, [ 9, 13 ] ] ]
expected: /Piloto · Sin rama declarada/
SUITE_EXIT=1
```

✅ Pruebas locales del frontend, ESLint de los archivos afectados y TypeScript.

```text
✔ los proyectos homónimos no mezclan recuentos aunque coincidan el hito y el número de issue (0.7861ms)
✔ un hito reúne repositorios del mismo proyecto y mantiene al padre antes de su subtarea una sola vez (0.4934ms)
✔ ordena los proyectos por nombre e identificador y deja los issues sin hito al final de cada proyecto (0.4944ms)
✔ los filtros de proyecto, repositorio, estado y vínculos mantienen el contexto del padre oculto (0.4205ms)
ℹ tests 77
ℹ suites 0
ℹ pass 77
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4727.3598
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
```

✅ Chrome local a 320, 390 y 1050 px en claro y oscuro con datos de ejemplo. Se comprobó la navegación con teclado y la actualización del listado.

```text
320 dark | proyecto ['#9', '#13', '#13'] | por hito: ['1 de 3', '0 de 1', '0 de 1'] | desborde 0
390 light | proyecto ['#9', '#13', '#13'] | por hito: ['1 de 3', '0 de 1', '0 de 1'] | desborde 0
1050 dark | Tab OK | 9 + repo 1 + sin rama + pendiente: hija #3 conserva #44 | 13 + sin ambos: #45 | petición simulada 1
Actualización | #13 desaparece y regresa | proyecto y repo sin selección | estado y vínculos conservados | desborde 0
Peticiones externas 0
CHROME_EXIT=0
```

⏭️ La vista con una cuenta vinculada real queda pendiente de inicio de sesión. No se cambiaron permisos, asignaciones ni datos de GitHub.

### 22-P-08 · Distinguir y filtrar issues por repositorio · 2026-12-13

- [x] Si varios repositorios comparten el mismo proyecto, número y título, cada enlace indica dueño, repositorio y número. Si la URL no corresponde al issue, se usa el identificador local del repositorio.
- [x] Con varios repositorios, el selector acota solo la lista GitHub. Se combina con el estado, conserva la familia del issue y recalcula los totales de cada hito. Al desaparecer el repositorio seleccionado, se vuelve a «Todos los repositorios» hasta una nueva elección.
- [x] Las ramas y nombres largos se parten en varias líneas sin ocultar datos. Se mantienen destinos, permisos y consultas.

❌ Reproducción previa en Chromium con respuestas simuladas de tres repositorios de un mismo proyecto.

```text
Árbol: ['- link "#44 Entrega":', '- link "#44 Entrega":', '- link "#44 Entrega":']
320 px | rama 158 caracteres | destinos 3 | textos distintos 1 | nombres accesibles distintos 1 | desborde documento/metadatos [0, 703] | red 0
```

✅ Pruebas del frontend con dependencias locales, ESLint sobre los TS, TSX y MJS modificados y TypeScript.

```text
✔ la referencia mantiene dueño y repositorio aunque se repitan nombre y número (2.1782ms)
✔ una URL ajena al issue usa la referencia local del repositorio (1.4275ms)
✔ filtrar por repositorio conserva la familia y recalcula los hitos sin alterar la lista original (3.4829ms)
✔ combinar repositorio y estado conserva el contexto del padre oculto y descarta hitos vacíos (1.4524ms)
✔ Mis tareas identifica el repositorio en cada enlace aunque los issues coincidan (491.5372ms)
ℹ tests 44
ℹ pass 44
ℹ fail 0
ℹ skipped 0
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
```

✅ Prueba del componente con CSS real en Chromium. Las cuatro lecturas corresponden a la inicial y tres actualizaciones simuladas. Se probó retirar y restablecer el repositorio.

```text
Chromium 159.0.8154.6
320px | rama 158 | Tab + Mayús+Tab 6/6 | 3 de 6 → 1 de 2 → 1 de 1 → vacío → 0 de 1 | opciones 4 → 3 → oculto → 4 | al volver Todos los repositorios (6) → elección manual acme/api (2) | desborde [0, 0] | lecturas 4 | escrituras 0 | red 0
390px | rama 158 | Tab + Mayús+Tab 6/6 | 3 de 6 → 1 de 2 → 1 de 1 → vacío → 0 de 1 | opciones 4 → 3 → oculto → 4 | al volver Todos los repositorios (6) → elección manual acme/api (2) | desborde [0, 0] | lecturas 4 | escrituras 0 | red 0
Orden de foco: ['acme/web#44 Entrega', 'acme/web#12 Subtarea', 'acme/api#44 Entrega', 'acme/api#12 Subtarea', 'otro/web#44 Entrega', 'otro/web#12 Subtarea']
1440px | rama 18 | Tab + Mayús+Tab 6/6 | 3 de 6 → 1 de 2 → 1 de 1 → vacío → 0 de 1 | opciones 4 → 3 → oculto → 4 | al volver Todos los repositorios (6) → elección manual acme/api (2) | desborde [0, 0] | lecturas 4 | escrituras 0 | red 0
```

⏭️ No se consultó la cuenta real del piloto ni se hicieron cambios en GitHub desde la interfaz. La prueba valida la presentación con datos sintéticos.

### 22-P-08 · Vínculos y disponibilidad de los issues · 13 de diciembre de 2026

- [x] Filtrar por falta de hito, rama declarada o ambos, y consultar issues con los dos vínculos. La rama puede existir en GitHub sin haberse declarado en el proyecto.
- [x] Combinar los vínculos con estado y repositorio, mantener los totales por hito sobre la selección y conservar el contexto de la tarea padre. Un hito titulado «Sin hito asignado» cuenta como hito.
- [x] Distinguir una consulta incompleta de una fallida. Los datos disponibles se marcan como parciales. Al fallar toda la actualización se ocultan el total y las filas anteriores. Las asignaciones internas se mantienen independientes.

❌ Reproducción con datos simulados y pruebas de 12-P-19 antes de incorporar el filtro.

```text
Parcial sin coincidencias | 0 issues | vacíos 0 | avisos 1
Error tras actualizar | 5 issues | filas 0 | No se pudo consultar GitHub en todos los repositorios.
ℹ tests 17
ℹ pass 12
ℹ fail 5
AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
TEST_EXIT=1
```

Al probar el fallo de actualización, el montaje estático iniciaba otra consulta y mostraba «Cargando». El caso de prueba ahora inspecciona la caché tras el fallo con `refetchOnMount: false` solo en esa consulta de prueba. En navegador se corrigió una expectativa sobre el repositorio elegido, que seguía disponible y debía conservarse.

✅ Componente en Chromium, red simulada, teclado y actualización. Los recuentos corresponden a todos, sin rama, sin hito, sin ambos y con ambos. Las lecturas se limitan a la carga, la respuesta parcial, el error y la recuperación.

```text
Chromium 159.0.8154.6
320px | teclado Tab/↓/Mayús+Tab OK | filtros [6, 4, 2, 1, 1] | web + pendientes sin rama #12 y #14 | parcial 0 issues · Parcial / Sin coincidencias en los datos disponibles. | error conteos 0, filas 0 | recuperación web 5 → 6 issues | desborde [0, 0] | lecturas 4 | escrituras 0 | red 0
390px | teclado Tab/↓/Mayús+Tab OK | filtros [6, 4, 2, 1, 1] | web + pendientes sin rama #12 y #14 | parcial 0 issues · Parcial / Sin coincidencias en los datos disponibles. | error conteos 0, filas 0 | recuperación web 5 → 6 issues | desborde [0, 0] | lecturas 4 | escrituras 0 | red 0
1440px | teclado Tab/↓/Mayús+Tab OK | filtros [6, 4, 2, 1, 1] | web + pendientes sin rama #12 y #14 | parcial 0 issues · Parcial / Sin coincidencias en los datos disponibles. | error conteos 0, filas 0 | recuperación web 5 → 6 issues | desborde [0, 0] | lecturas 4 | escrituras 0 | red 0
```

✅ Suite de Node del frontend sobre una copia aislada, comprobación de tipos y ESLint sin advertencias en los archivos modificados.

```text
✔ al combinar vínculos, estado y repositorio se cuentan solo los issues visibles, con su contexto (1.1903ms)
✔ GitHub distingue resultados parciales de un fallo al actualizar y oculta el total anterior (69.8537ms)
ℹ tests 51
ℹ suites 0
ℹ pass 51
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4945.2358
SUITE_EXIT=0
AVISOS_QUERYFN=0
ESLINT_EXIT=0
TSC_EXIT=0
```

⏭️ No se consultaron issues de cuentas reales desde el portal ni se modificaron ramas, asignaciones o hitos del proyecto piloto. La prueba cubre la presentación de los datos recibidos.

### 22-P-08 y 12-P-19 · Alcance del estado y recuentos incompletos · 2026-12-13

- [x] Al filtrar por «En curso», se mantienen las tareas internas que cumplen el filtro. El panel de GitHub explica que la consulta solo distingue issues abiertos y cerrados. No muestra un falso cero ni declara que no hay asignaciones.
- [x] «Ver todos los estados» restablece el estado compartido y devuelve el foco a «Actualizar issues». Se conservan los filtros de repositorio y vínculos, sin una petición adicional.
- [x] Si faltan repositorios, cada recuento por hito se marca como parcial. Los títulos largos se ajustan al ancho disponible.

❌ Antes, con un issue asignado y un hito incompleto, las pruebas de regresión devolvieron estos extractos.

```text
ℹ pass 8
ℹ fail 2
AssertionError [ERR_ASSERTION]: The input did not match the regular expression /Parcial/. Input: 'Entrega 1 de 2'
0 issues Actualizar issues Todos los issues Sin rama declarada Sin hito asignado Sin hito ni rama declarada Con hito y rama No hay issues asignados para mostrar con este filtro.
```

✅ Suite de Node en una copia aislada, ESLint de los archivos modificados, TypeScript y Chrome con datos de ejemplo.

```text
✔ Mis tareas marca como parcial cada recuento por hito hasta recuperar todos los repositorios (62.6049ms)
✔ En curso filtra las tareas internas sin mostrar un falso cero de issues (302.7373ms)
ℹ tests 53
ℹ pass 53
ℹ fail 0
ℹ skipped 0
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
320 dark | hito de 140 | 2 de 3 · Parcial / 0 de 2 · Parcial | desborde 0
390 light | aviso sin falso cero | Tab + Enter | foco Actualizar issues | repo 2 + sin rama | 2 issues | GET simulado 1 | desborde 0
1440 dark | aviso sin falso cero | Tab + Enter | foco Actualizar issues | repo 2 + sin rama | 2 issues | GET simulado 1 | desborde 0
Peticiones externas 0
CHROME_EXIT=0
```

⏭️ No se consultó un tablero real de GitHub Projects. El contrato actual solo expone `pending` y `done`. El mapeo del tablero y sus permisos siguen pendientes en 12-P-17.

### 22-P-08 y 12-P-19 · Recuperar el perfil antes de mostrar asignaciones · 2026-12-13

- [x] La sección espera el perfil vigente antes de consultar o mostrar tareas internas e issues. Si falla la lectura, incluso al refrescar una sesión con datos en caché, ofrece **Reintentar**. Las cuentas externas no reciben controles de equipo. No se modifican los permisos de la API ni las credenciales.

**Falló antes del ajuste** en la base `e28491a`. Reproducción con datos ficticios.

```text
✖ mientras carga el perfil se omiten métricas, asignaciones y acciones de Mis tareas (7.6646ms)
✖ si falla la segunda lectura del perfil se oculta la caché hasta recuperar el perfil (17.1777ms)
✖ los roles externos no ven las asignaciones anteriores aunque se conserve el mismo identificador (9.6186ms)
```

**Pasó después del ajuste** en la copia aislada del frontend con las dependencias locales.
Se ejecutó `node --test "tests/*.mjs"`, ESLint sobre los dos archivos con
`--max-warnings 0` y `tsc --noEmit`. La prueba de navegador usa React Query
y datos simulados.

```text
✔ un cambio rechazado conserva las consultas y permite reintentar (113.8066ms)
ℹ tests 76
ℹ suites 0
ℹ pass 76
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6822.938
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
Chrome 158.0.8127.108
PASÓ 390 dark recarga | alertas=1 KPI=0 enlaces=0 selectores=0 | Tab+Enter | recuperado KPI=4 tarea=#123 issue=#44 | desborde=0 red=0 errores=0
PASÓ 390 dark | mismo ID client/partner sin datos ni consultas de tareas | collaborator sin Nueva tarea | super_admin con Nueva tarea
PASÓ 390 dark inicial | alertas=1 KPI=0 enlaces=0 selectores=0 | Tab+Enter | recuperado KPI=4 tarea=#123 issue=#44 | desborde=0 red=0 errores=0
PASÓ 1050 light recarga | alertas=1 KPI=0 enlaces=0 selectores=0 | Tab+Enter | recuperado KPI=4 tarea=#123 issue=#44 | desborde=0 red=0 errores=0
PASÓ 1050 light | mismo ID client/partner sin datos ni consultas de tareas | collaborator sin Nueva tarea | super_admin con Nueva tarea
PASÓ 1050 light inicial | alertas=1 KPI=0 enlaces=0 selectores=0 | Tab+Enter | recuperado KPI=4 tarea=#123 issue=#44 | desborde=0 red=0 errores=0
```

**No se ejecutó** contra datos reales. La prueba local aísla el componente.
La integración completa se comprueba por separado en el CI del PR.

### 22-P-04 · Avance de GitHub al abrir el Centro de mando · 2026-12-14

**Verificado en local.** Las pruebas de interfaz amplían [12-P-19](12-MODULO-PROYECTOS.md). En el piloto de prueba, Desarrollo muestra **24 %** porque se cerraron 5 de los 21 issues de sus hitos. El avance total pondera las etapas visibles por su peso.

- [x] Al abrir un proyecto con repositorio de GitHub, un administrador autorizado consulta `GET /tracking/projects/{id}/phases/github`. La caché separa los proyectos y los usuarios. La vista actualiza los hitos cada 60 segundos en primer plano. El portal, la previsualización del cliente y los proyectos completados conservan el seguimiento guardado.
- [x] El porcentaje manual de cada etapa tiene prioridad, incluso si vale 0 %. Una etapa con issues y ninguno cerrado registra 0 %. Un hito vacío no aporta un porcentaje.
- [x] **Actualizar hitos** vuelve a consultar sin escribir en la base. **Sincronizar con GitHub** usa el mismo cálculo y guarda el avance y la fecha cuando se leen todos los repositorios. Si falla una lectura, se informa el problema y se conserva la última lectura completa disponible o el seguimiento guardado.

✅ **Pasó el backend** con Python 3.12, SQLite temporal y GitHub simulado. En `PY-MK/backend/tests/` se ejecutaron `test_tracking_github_progress.py`, `test_sincronizar_github.py` y `test_seguimiento.py`. La prueba del GET comprobó que todas sus sentencias SQL fueran `SELECT`.

```text
...............................................................          [100%]
63 passed, 5 warnings in 33.63s
```

✅ **Pasó el frontend** con `node --test --test-isolation=none tests/tracking-github-progress.mjs tests/task-reference.mjs` en `PY-MK/frontend`. Extracto de la salida.

```text
✔ al abrir el Centro de mando, 5 de 21 son 24% sin guardar ni consultar dos veces (102.6787ms)
✔ la lectura conserva los porcentajes manuales y distingue un hito con cero cierres (153.6186ms)
✔ si falla GitHub se conserva la lectura completa o el avance guardado y se ofrece reintentar (123.7276ms)
✔ sin repositorio, sin acceso, en portal o con el proyecto completado se omite la lectura (80.3684ms)
ℹ tests 27
ℹ suites 0
ℹ pass 27
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4200.265
```

✅ **Pasaron** ESLint con `--max-warnings 0` sobre los tres archivos de seguimiento del frontend, TypeScript con `--noEmit --incremental false` y `git diff --check` para el cambio de seguimiento. Los tres terminaron sin salida y con código 0.

✅ **Pasó la comprobación del avance en Chrome local** con la API de Ninja Tech en ejecución y respuestas simuladas de GitHub.

```text
PILOTO closed=5 total=21 percent=24 ESCRITURAS_ETAPAS=0
NAVEGADOR_DESARROLLO 1
```

⏭️ **No se ejecutó contra GitHub real ni producción.** Los datos sintéticos permiten comprobar el cálculo y la ausencia de escrituras al abrir el Centro de mando. La disponibilidad de la aplicación de GitHub y los recuentos de repositorios reales quedan fuera de esta verificación.

## Propuesta para `22-P-01`

✅ Cerrada con la tabla `project_tasks`. El contrato vigente se describe en la ficha de planificación 22. Se retiró el esquema tentativo para evitar mantener dos versiones.

## 22-P-06 · Criterio de cierre

Vincular la tarea con un hallazgo o ticket del mismo proyecto y organización. Probar navegación en ambos sentidos, visibilidad por rol y rechazo de referencias fuera del alcance del usuario. Mantener operativas las tareas sin vínculo.

## 22-P-06 · Tarea y evidencia · 2026-12-14

Se puede relacionar una incidencia al proyecto de su mismo cliente desde Tickets. Los cambios aprobados conservan el proyecto de la conversión y las nuevas tareas generadas enlazan su ticket. Desde Mis tareas, administración puede crear o editar una tarea, asignarla y elegir un ticket o su hallazgo del proyecto, o dejarla sin vínculo. En el sentido inverso, el ticket o hallazgo permite abrir la tarea. Cada lectura vuelve a comprobar proyecto, organización, cliente y permisos del módulo de origen. La consulta de tareas del cliente no muestra el vínculo interno.

La revisión `20261221_11` agrega referencias opcionales, sin inventar asociaciones históricas. Se mantiene el acceso personal del colaborador y la comprobación de membresía al cambiar la asignación desde el selector.

✅ Verificación local del cambio con datos ficticios

```text
26 passed, 2 warnings in 11.38s
ℹ tests 40
ℹ pass 40
ℹ fail 0
ℹ skipped 0
LINT=0
TS=0
```

⏭️ Sin escrituras de prueba sobre producción. [Pruebas del candidato integrado](33-PLATAFORMA-ENTREGA-Y-AUTOMATIZACION.md#pruebas-de-equipo-documentos-y-trazabilidad).

## 22-P-04 y 22-P-08 · Lecturas de GitHub sin hitos o sin issues visibles · 2026-12-16

- [x] En Mis tareas y en el panel personal del Centro de mando, una lista vacía indica que no hay issues visibles. La respuesta personal no distingue entre una lista sin asignaciones, una cuenta sin acceso y un repositorio con las tareas deshabilitadas. La interfaz sugiere qué revisar sin atribuir una causa.
- [x] Mis tareas menciona los filtros solo cuando la consulta devolvió issues y ninguno coincide. Una lectura parcial conserva la advertencia y un fallo ofrece volver a actualizar.
- [x] El seguimiento diferencia cero hitos, hitos sin issues vinculados a las etapas y cero cierres sobre un total conocido. Si no hay hitos, retira la cifra de la consulta en vivo y conserva el seguimiento guardado. Solo una lectura correcta con `manifest: false` indica que falta `ninjatech.json` y explica la búsqueda por nombre o clave de etapa.

✅ Pasaron las pruebas de renderizado con datos sintéticos, ESLint con `--max-warnings 0` sobre los seis archivos del frontend modificados, `tsc --noEmit --incremental false` y `git diff --check`. Extracto de la salida en `PY-MK/frontend` con Node 24.22.1.

```text
node --test --test-isolation=none tests/project-issues.mjs tests/task-reference.mjs tests/tracking-github-progress.mjs
✔ una lectura parcial no presenta como total ni como vacío el resultado de un proyecto (10.4774ms)
✔ Mis tareas no atribuye una lista vacía a filtros o permisos sin evidencia (148.8778ms)
✔ GitHub distingue resultados parciales de un fallo al actualizar y oculta el total anterior (89.3396ms)
✔ En curso filtra tareas e issues, conserva vínculos y no suma cierres al hito (262.6113ms)
✔ la sincronización completa informa los hitos de cada repositorio, incluso si no hay ninguno (274.8383ms)
✔ la lectura conserva los porcentajes manuales y distingue un hito con cero cierres (358.2877ms)
✔ el avance diferencia una lectura sin hitos de hitos sin issues vinculados a las etapas (401.3215ms)
ℹ tests 50
ℹ suites 0
ℹ pass 50
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 12508.928
TEST=0
LINT=0
DIFF=0
TS=0
```

⏭️ No se ejecutaron pruebas con GitHub real ni en producción. Esta comprobación local cubre la presentación de respuestas simuladas. El build y las puertas integrales quedan para CI.

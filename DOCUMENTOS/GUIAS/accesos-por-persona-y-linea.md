# Accesos por persona y por línea

Guía para `super_admin`. Estos pasos aplican cuando la pantalla **Accesos** esté disponible. Consulta el [estado de implementación](../IMPLEMENTACION/37-ACCESOS-GRANULARES.md) y el [contrato de accesos](../PLANIFICACION/37-ACCESOS-GRANULARES.md).

## Cómo se decide el acceso efectivo

`none` impide ver y usar el módulo; `read` permite consultar, pero el backend rechaza las escrituras; `write` permite las operaciones que autorice el rol, además de las que habilite un permiso fino cuando corresponda.

| Orden | Qué se aplica | Ejemplo |
| --- | --- | --- |
| 1. Rol | Parte de `write` si el rol puede usar alguna pantalla del módulo; si no, parte de `none`. Es el techo. | Si el rol no tiene acceso a Clientes, un ajuste personal no puede concederle `read`. |
| 2. Familia | Un módulo Sec o Dev queda en `none` si la persona no trabaja en esa familia. | Una persona que solo trabaja en Dev parte de `none` para un módulo Sec, aunque su rol permita usarlo. |
| 3. Línea | La política de una línea puede limitar a `read` o `none`. Entre varias líneas gana la más generosa; una línea sin política no limita. | Si una línea fija `none` y otra fija `read` para Clientes, prevalece `read` si el acceso de partida lo permite. |
| 4. Ajuste personal | Prevalece sobre la política de línea sin superar el techo del rol. Al quitarlo, se vuelve al nivel heredado. | Si la línea no limita Clientes, puedes fijar `read` solo para una persona sin cambiar el acceso de sus compañeros. |

El `super_admin` tiene acceso total y el cliente usa el portal; ninguno entra en este cálculo.

## Dar solo lectura en Clientes a un colaborador

1. Ve a **Accesos → Por persona** y selecciona al colaborador. Comprueba que su rol permite usar Clientes.
2. Fija **Clientes** en `read` y guarda. Verifica que el nivel efectivo sea `read`: podrá consultar el módulo, pero no crear, editar ni eliminar datos.

## Hacer instructor de rutas a un colaborador

1. En **Accesos → Por persona**, selecciona al colaborador y concede **Instructor de rutas** (`training.instructor`). Guarda el cambio.
2. Verifica que el módulo de formación tenga al menos `read`. Con `read` podrá consultar el avance del equipo; para editar o asignar rutas, validar avances o realizar otras operaciones de escritura, el módulo debe quedar en `write`, siempre dentro del techo de su rol.

## Limitar el acceso de una línea

1. Ve a **Accesos → Por línea**, selecciona la línea y elige el módulo.
2. Fija `read` para permitir solo consultas o `none` para impedir el acceso, y guarda. Para dejar de limitar desde esa línea, quita la política.
3. Comprueba el nivel efectivo de los miembros afectados: otra línea más permisiva o un ajuste personal puede cambiar el resultado.

## Responder «¿quién puede ver X?»

En **Accesos → Quién ve qué**, consulta el módulo X. Entre las personas sujetas al cálculo, las cuentas activas con nivel efectivo `read` o `write` pueden verlo; las que tienen `none`, no. Si necesitas explicar el resultado de una persona, revisa el origen del nivel efectivo: rol, familia, línea o ajuste personal.

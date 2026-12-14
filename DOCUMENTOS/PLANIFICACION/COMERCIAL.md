# Comercial · Accesos y recorridos

Desde Inicio → Comercial, mostrar únicamente accesos visibles y autorizados. Un administrador que solo usa Ideas, Soluciones o Cotizaciones debe poder llegar al módulo sin habilitarle Clientes o Posibles clientes.

| Persona | Qué puede hacer | Límite |
| --- | --- | --- |
| Super admin | Gestiona el catálogo y el flujo de su organización | La navegación respeta sus menús. No cruza organizaciones. |
| Admin | Trabaja con módulos y líneas habilitados. Puede tener un único acceso | Requiere tanto el permiso de origen como el del cambio que genera en otro módulo |
| Colaborador | Consulta las fichas de Clientes a su alcance | Sin gestión comercial ni administración de accesos |
| Cliente | Usa su portal y decide sobre las cotizaciones propias que le corresponden | Sin acceso al panel interno |
| Aliado | Usa sus proyectos de portal según la asignación | Sin acceso al panel interno |

## Criterios de aceptación

1. Desde Inicio, abrir los leads abiertos o una solicitud de servicio con la misma línea. Distinguir la solicitud de servicio de la solicitud que se cotiza.
2. Consultar una ficha de cliente sin descargar datos de módulos denegados. El consolidado requiere el permiso de exportación y sus fuentes. Cambiar accesos requiere escritura en Clientes y Usuarios.
3. Al editar un catálogo, mostrar solo datos vinculados autorizados. Guardar relaciones exige lectura de ambos listados. Un cambio de vínculos conserva los de otras líneas fuera del alcance del editor.
4. Un contacto convertido conserva su estado ganado. Convertirlo requiere escribir en Clientes. Buscar ideas y consultar su prompt en lectura debe funcionar sin dar permiso para cambiarlo.
5. Para crear un proyecto desde una solicitud se requiere escribir en Servicios y Proyectos y leer Clientes. Desde una idea se necesita escribir en Ideas y Proyectos, leer Servicios y, si se elige cliente, leer Clientes.
6. Si falta área, se permite completarla en catálogo o bandeja. Solo se admiten áreas activas de la organización o globales, respetando la familia de la línea. Asignaciones simultáneas no deben sobreescribir el área.
7. En la bandeja de cotizaciones, seguir la última versión y poder volver a las anteriores. La ventana de siete días considera la fecha de Lima. Una aprobación del equipo genera una orden y requiere escritura en ambos módulos. La decisión del cliente mantiene su flujo propio.

El [importador 36-P-07](36-MODULO-ORDENES-DE-TRABAJO.md#36-p-07--importación-de-órdenes-desde-excel) está en revisión con validación por fila y confirmación separada. La revisión de gerencia se integró en #424. [36-P-08](36-MODULO-ORDENES-DE-TRABAJO.md) añade topes por moneda, revisión de gerencia y avisos de vencimiento y asignación. La bandeja filtra por última versión de cada solicitud. La API devuelve hasta 500 registros por listado. Cuando se alcanza el límite, la interfaz lo advierte.

[Ver evidencia de la entrega](../IMPLEMENTACION/COMERCIAL.md)

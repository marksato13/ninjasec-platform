# Ninja Cloud y Ninja Infra en el Dashboard

**Propuesta del 14 de diciembre de 2026** · Extensión de [Inicio](02-MODULO-DASHBOARD.md) (02-P-08) y [modos de trabajo](34-MODOS-NINJA-SEC-Y-NINJA-DEV.md) (34-P-04 y 34-P-05). Este plan no activa servicios, cobros, sincronizaciones ni permisos.

## Qué conviene construir primero

Ofrecer **Cloud** e **Infra** como dos vistas operativas del mismo Inicio. Si un responsable entra a Cloud, debe poder ubicar los entornos sin responsable y abrir la lista exacta. Si entra a Infra, debe poder decidir qué sede atender y qué equipos requieren revisión. Para ambos se conserva una sola ficha del cliente y un solo historial de proyecto.

Hay tres conceptos que conviene mantener separados.

| Concepto | Evidencia actual | Decisión |
| --- | --- | --- |
| Línea comercial | El [catálogo inicial](../../PY-MK/backend/app/db/migrations/versions/20261206_01_lineas_de_negocio.py) ya crea `cloud` e `infra` bajo `sec`. | Resolver por código y organización. Reutilizar sus identificadores y consultar cuáles siguen activas y permitidas en cada organización. |
| Familia de acceso | El [modelo de líneas](../../PY-MK/backend/app/db/models/business_line.py) contempla `sec`, `dev` o familia vacía. El [selector](../../PY-MK/frontend/src/lib/modo.ts) ofrece Todo, Ninja Sec y Ninja Dev. | Conservar familias y permisos actuales. Filtrar cada vista nueva por la línea exacta autorizada en servidor. Pertenecer a Sec por sí solo nunca habilita ambas vistas. |
| Plantilla de seguimiento | [Las fases](../../PY-MK/backend/app/core/fases.py) usan `infra` también para nube y seguridad. | Conservar las fases del proyecto. Para saber si pertenece a Infra usar su línea y nunca el nombre de su plantilla. |

La disponibilidad se resuelve en este orden. El servidor determina el alcance de la persona, después filtra los registros y recién entonces calcula los indicadores. Si una sede o recurso sirve a varios equipos, su asociación debe quedar explícita. Los casos sin línea verificable van a «Por clasificar» para quien ya pueda verlos. Una plantilla, el nombre de un cliente o un título parecido no autorizan la asociación. En Todo se cuenta cada entidad una sola vez por ID.

## Menú y composición de las vistas

- **Inicio** conserva Dirección, Comercial y Operaciones según el perfil. En las vistas de línea se elige Sec, Dev, Cloud o Infra según disponibilidad. Si hay varias, en móvil se ofrece un selector con nombres completos. Si solo hay una se entra directamente.
- **Comercial y Operación** conservan Clientes, Servicios, Proyectos, Órdenes de trabajo, Mis tareas, Ventanas y Tickets. Los enlaces de cada gráfico abren los mismos listados con línea, periodo y estado visibles. Volver conserva los filtros.
- **Herramientas de línea** reúne únicamente las funciones especializadas del contexto elegido. Las herramientas compartidas se enlazan con filtros. Dispositivos y Topología se consultan en una misma ficha. Los avisos de coordinación permanecen en el Inbox del proyecto.
- **Control y Equipo** conservan administración, auditoría, reportes y personas según sus permisos. El portal del cliente y el del aliado mantienen su navegación propia.

### Cloud · ¿Qué entorno necesita atención?

| Sección propuesta | Qué verá y podrá hacer el equipo autorizado | Qué se aprovecha |
| --- | --- | --- |
| Entornos y cuentas | Filtrar por cliente, proveedor, ambiente y responsable. Abrir el sistema o proyecto de origen. Una referencia lógica identifica la cuenta sin almacenar claves. | [Sistemas, entornos y despliegues](../IMPLEMENTACION/35-NINJA-DEV-OPERACION-Y-CLIENTES.md). Añadir asociaciones explícitas para los recursos sin sistema. |
| Continuidad y vencimientos | Ordenar certificados, dominios o renovaciones por días restantes. Asignar la tarea y adjuntar evidencia. | Fechas existentes y [documentos versionados](19-MODULO-DOCUMENTOS.md). Definir los tipos que falten y su fuente antes de emitir avisos. |
| Cambios y entregas | Revisar el cambio, su aprobación, la ventana, el resultado y la versión entregada. | Tickets, ventanas, despliegues y aceptación. Un cambio aprobado genera una tarea enlazada una sola vez. |
| Costos, en una fase posterior | Comparar gasto mensual con presupuesto vigente por cuenta y moneda. Señalar cierres incompletos. | Empezar con cortes manuales validados. Requiere permiso financiero específico y conciliación antes de conectar un proveedor. |

**Diseño.** Abrir con un calendario de vencimientos de 30 días y una lista ordenada por fecha. La barra de cobertura muestra cuántos entornos tienen responsable. Al seleccionar la parte pendiente se filtra la tabla. El botón «Asignar responsable» aparece solo con permiso de escritura.

### Infra · ¿Qué sede atender primero?

| Sección propuesta | Qué verá y podrá hacer el equipo autorizado | Qué se aprovecha |
| --- | --- | --- |
| Sedes e inventario | Pasar de cliente a sede, activo y responsable. Identificar activos críticos sin dueño o sin clasificación. | [Dispositivos](05-MODULO-DISPOSITIVOS.md), sedes y catálogo de equipos. Agregar un vínculo de alcance cuando la sede atienda varias líneas. |
| Topología | Desde un equipo, abrir su ubicación en el diagrama y las dependencias de la sede. | [Topología disponible en Dispositivos](../IMPLEMENTACION/23-MODULO-TOPOLOGIA.md). Evitar un segundo editor y otro inventario. |
| Mantenimiento | Priorizar incidencias pendientes, abrir la orden, programar la ventana y registrar resultados. | [Órdenes de trabajo](36-MODULO-ORDENES-DE-TRABAJO.md), tickets, tareas y ventanas. Mantener separados incidente y mantenimiento programado. |
| Evidencias y conformidad | Comparar la revisión previa y posterior, publicar el acta aprobada y dejar trazabilidad de la entrega. | Revisiones, versiones, casos de aceptación y seguimiento del proyecto. |

**Diseño.** Una matriz por sede combina equipos críticos, asignaciones pendientes y próximas ventanas. Al elegir una fila aparece el detalle de equipos y sus órdenes. En celular se prioriza la sede con pendientes y se abre la ficha por toque. Una lectura antigua se rotula «Sin lectura reciente» y nunca se interpreta como una caída.

### Criterios visuales compartidos

Conservar la tipografía de la plataforma, alinear etiquetas a la izquierda y cifras a la derecha con dígitos tabulares. Reservar el azul del producto para navegación y foco. Identificar Cloud con nube y azul petróleo, Infra con nodos y ocre. El estado se comunica con texto e icono, además del color. Revisar contraste en claro y oscuro, navegación por teclado, tabla equivalente a cada gráfico, foco al volver y lectura sin desplazamiento horizontal a 360 px.

## Indicadores propuestos y metas

Las cifras siguientes son **ejemplos de prueba**, nunca objetivos contractuales. El responsable configura su meta personal por vista. Las metas de equipo con fecha de vigencia requieren una decisión adicional. El contrato actual de [metas personales](../../PY-MK/backend/app/modules/dashboard/routers/goals.py) deberá admitir estas vistas por separado antes de guardarlas. Una meta de Cloud no debe sobrescribir la de Sec ni la de Infra.

| Vista | Definición y acceso al detalle | Ejemplo de meta |
| --- | --- | --- |
| Cloud · Entornos sin responsable | Contar entornos activos distintos, asociados a la línea, sin responsable vigente. Abrir «Entornos pendientes». | Máximo 0. Si 6 de los 8 entornos tienen responsable, quedan 2 pendientes. |
| Cloud · Próximos vencimientos | Contar renovaciones distintas de recursos activos, sin resolver, entre hoy y el día 29 inclusive. Separar vencidos y fechas desconocidas. | Máximo 2. Mostrar el día y el responsable de cada pendiente. |
| Infra · Alta criticidad sin responsable | Contar equipos distintos de la línea con criticidad alta o crítica (`high`, `critical`) sin responsable asignado. Separar equipos sin clasificar. | Máximo 0. Desde la sede abrir solo la lista que explica el total. |
| Infra · Tickets sin asignar | Contar tickets de Infra sin responsable en estados abierto, en curso o pendiente. Excluir resueltos y cerrados. | Máximo 1. Si hay 3, mostrar «2 por encima del límite». |

El corte de fechas utiliza la hora de Lima para esta organización. Una lectura fallida ofrece reintento. La falta de permiso oculta el indicador y evita su consulta. Cero significa que la consulta válida devolvió una lista vacía. La cobertura porcentual requiere un denominador mayor que cero y debe mostrar también la fracción. Un vencimiento sin fecha no se convierte en uno al día.

## Quién puede ver y decidir

Aplicar el [contrato de accesos](37-ACCESOS-GRANULARES.md) en las consultas, gráficos, listados, detalles y exportaciones. Ocultar un enlace es solo una ayuda visual.

| Perfil | Alcance propuesto | Restricciones |
| --- | --- | --- |
| Super Admin | Dirección, líneas habilitadas de su organización y asignación de responsables. | Toda acción crítica deja evidencia. Ningún acceso cruzado a otras organizaciones. |
| Admin | Vistas de líneas concedidas y proyectos dentro de su alcance. | En proyecto privado ajeno, solo el resumen permitido. Excluir del detalle y los cálculos las cifras sensibles. La membresía en un proyecto de otra línea no abre toda su cartera. |
| Carnalito | Mi trabajo con órdenes, tareas y equipos vinculados a sus asignaciones. | Puede registrar evidencia según permisos. Sin cartera comercial, presupuestos, auditoría global ni datos de otras sedes. |
| Cliente | Portal con sus proyectos, entregas publicadas y ventanas que le corresponden. | Sin borradores, costos internos, identificadores de acceso, topología interna ni registros de otros clientes. |
| Aliado | Proyectos asignados, entregas propias o compartidas expresamente y liquidaciones que le correspondan. | Sin cartera de la línea, contratos ajenos ni pagos de otros aliados. |

Comprobar las capacidades de exportar reportes y ver presupuestos por separado. Para una futura vista de gasto del proveedor definir un permiso propio. Un usuario de solo lectura puede consultar su alcance y personalizar su meta sin cambiar registros operativos.

## Dos recorridos para validar con datos de ejemplo

1. **Cloud, renovación de un certificado.** La responsable abre «Próximos vencimientos», selecciona el entorno de pruebas y crea una solicitud de cambio. Tras la aprobación, el técnico registra la intervención y adjunta evidencia. La responsable valida la nueva fecha y publica la entrega al cliente. Si la fecha sale del intervalo, el contador disminuye en uno. Reabrir el registro muestra el mismo historial. Si falta aprobación, el trabajo queda pendiente.
2. **Infra, mantenimiento de una sede.** El coordinador abre «Tickets sin asignar», asigna un ticket a un técnico, vincula equipo y orden, y coordina el horario por Inbox. El cliente aprueba la intervención en Ventanas de trabajo. Un aviso de Inbox no reemplaza la aprobación. El técnico registra dos comprobaciones y adjunta el acta. El cliente revisa la versión publicada. Asignar retira el ticket de la cola sin cerrarlo. La conformidad permite cerrar la orden. Un aliado convocado para otra sede no ve el acta.

## Orden de implementación y prueba de salida

| Etapa | Responsable sugerido | Condición de salida |
| --- | --- | --- |
| 1. Delimitar líneas | Responsable de plataforma y responsables de Cloud e Infra | Conciliar registros sin línea, sedes compartidas y proyectos privados. Probar dos organizaciones, cinco perfiles, acceso directo y revocación. Un ID de otra organización devuelve 404. |
| 2. Publicar vistas de lectura en pruebas | Equipo de Dashboard y QA | En un cliente mixto, dos proyectos Cloud y uno Infra suman tres en Todo. Cada gráfico abre su lista exacta. Una persona con acceso exclusivo a Infra no recibe las cifras Cloud aunque ambas líneas compartan cliente. Probar error, cero, ausencia de datos y acceso restringido. |
| 3. Metas y operación | Equipo de proyectos y QA | Ejecutar ambos recorridos, verificar aislamiento al recargar y cambiar de perfil, comprobar permiso de lectura y que reintentar no duplique tareas, órdenes ni avisos. |
| 4. Ampliar por demanda | Dirección y responsables de línea | Evaluar costos, conectores y familias independientes con evidencia de necesidad. Exigir un piloto reversible y un responsable por fuente. |

Si se necesitan políticas de familia realmente distintas, el agente principal debe planificar por separado el cambio de esquema y permisos (T4), la compatibilidad con filtros guardados, las pruebas de migración y reversión en una base desechable y el respaldo verificado antes de publicar. La propuesta actual mantiene el catálogo y los datos intactos.

## Cómo extender el menú al resto de líneas

Las 17 líneas del catálogo inicial se resumen en Dev, Sec, Cloud e Infra y las 13 de esta tabla. La activación vigente se comprueba en cada organización. El estado de origen sirve para planificar y no prueba que una organización ya utilice el servicio. En Inicio se elegiría primero la vista de trabajo y después una línea autorizada. El lateral mostraría solo módulos con acciones disponibles, sin duplicar Proyectos ni Clientes.

| Orden sugerido | Línea | Secciones que reuniría | Primera decisión e indicador |
| --- | --- | --- | --- |
| Tras Cloud e Infra | Auditoría | Revisiones, hallazgos, documentos y planes de acción | Priorizar hallazgos abiertos con fecha vencida. |
| Tras Cloud e Infra | Automate | Sistemas, integraciones, tareas y bitácora | Revisar flujos con última ejecución fallida. Sin bitácora, indicar falta de lectura. |
| Según demanda | Support | Tickets, acuerdos de servicio y órdenes | Atender tickets abiertos sin responsable. |
| Según demanda | Backup | Inventario, ventanas y actas de recuperación | Revisar activos sin prueba de recuperación vigente. |
| Según demanda | DevOps | Sistemas, despliegues y cambios | Revisar despliegues fallidos por entorno y periodo. |
| Según demanda | QA | Casos de aceptación, pruebas y versiones | Liberar entregas solo cuando se resuelvan los casos bloqueantes. |
| Según demanda | Design | Requisitos, propuestas y documentos versionados | Solicitar decisión sobre propuestas pendientes. |
| Según demanda | Data | Fuentes, reportes y controles de calidad | Identificar fuentes con actualización vencida. |
| Según demanda | IA | Proyectos, evaluaciones y costos autorizados | Revisar evaluaciones sin aprobación antes de liberar una versión. |
| Según demanda | Consulting | Órdenes, hitos, actas y decisiones | Asignar compromisos pendientes sin responsable. |
| Según demanda | Academy | Formación, grupos y certificaciones | Priorizar inscripciones próximas al vencimiento. |
| Bajo autorización específica | SOC | Alertas, incidentes y seguimiento | Escalar incidentes sin asignar con alcance explícito. |
| Bajo autorización específica | Pentest | Alcance autorizado, evidencias restringidas e informes | Verificar aprobaciones pendientes y fechas de vigencia. |

**Regla de incorporación.** El responsable de una línea debe definir el registro que se cuenta, su fecha de corte, quién lo ve y qué acción toma al abrirlo. QA reproduce un caso visible, uno fuera de alcance y uno sin datos. Si el módulo ya existe, se presenta filtrado. Si no existe la fuente del indicador, se planifica su captura antes de activar la vista.

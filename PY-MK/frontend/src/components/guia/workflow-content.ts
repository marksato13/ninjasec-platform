// Flujo común: DOCUMENTOS/NINJA-DEV/01, 03, 05 y 06; operación: planes 34 y 35.
export const methodologies = {
  Libre: {
    summary: "Acuerda hitos y responsables; usa una lista corta de tareas sin una cadencia fija.",
    preparation: "Ordenar tareas por dependencia y acordar el siguiente hito.",
    delivery: "Implementar, revisar y mostrar avances al completar cada hito.",
  },
  Scrum: {
    summary: "Organiza el trabajo en sprints de 1–2 semanas con un objetivo, revisión y retrospectiva.",
    preparation: "Refinar el backlog y elegir un objetivo y trabajo según la capacidad del sprint.",
    delivery: "Verificar el incremento, mostrarlo en la revisión del sprint y acordar una mejora en la retrospectiva.",
  },
  Kanban: {
    summary: "Visualiza el flujo continuo y limita el trabajo en curso (WIP) para terminar antes de empezar más.",
    preparation: "Ordenar la cola, acordar límites de WIP y definir cuándo puede avanzar una tarjeta.",
    delivery: "Tomar la siguiente tarjeta cuando haya capacidad y revisar bloqueos y tiempo de ciclo.",
  },
};

export const stages = [
  {
    id: "discovery",
    title: "Descubrir y acordar",
    steps: ["Registrar la solicitud y confirmar quién decide.", "Entrevistar a usuarios y acordar prioridades y criterio de éxito.", "Preparar propuesta, estimación y alcance de trabajo (SOW)."],
    approval: "El cliente aprueba por un canal trazable la versión del alcance y las condiciones comerciales.",
    links: [{ href: "#reuniones-con-el-cliente", label: "Reuniones con el cliente" }],
  },
  {
    id: "preparation",
    title: "Preparar el trabajo",
    steps: ["Hacer el kickoff: responsables, accesos autorizados y responsable de aceptación.", "Escribir historias, criterios verificables y datos de prueba; registrar decisiones técnicas relevantes."],
    approval: "El líder de proyecto confirma que el alcance está aprobado y que el primer trabajo tiene criterios y datos de prueba.",
    links: [{ href: "#documentos-del-proyecto", label: "Plantillas de documentos en la guía" }],
  },
  {
    id: "delivery",
    title: "Construir y demostrar",
    steps: ["Implementar en rama, revisar el código y guardar evidencia de pruebas.", "Mostrar el flujo con datos de prueba y registrar decisiones y observaciones."],
    approval: "Calidad verifica los criterios. Si cambia el alcance, el cliente aprueba el impacto antes de ejecutar el cambio; el silencio no es aprobación.",
    links: [{ href: "#uso-de-ia", label: "Uso responsable de IA en la guía" }],
  },
  {
    id: "acceptance",
    title: "Validar y desplegar",
    steps: ["Ejecutar pruebas de aceptación (UAT) en el entorno acordado y repetir los casos observados.", "Comprobar respaldo y reversión; registrar versión, entorno y resultado de la prueba de humo."],
    approval: "El cliente acepta la UAT (o deja una excepción escrita para defectos críticos o altos) y se obtiene aprobación humana para la ventana de producción.",
    links: [{ href: "#despliegues", label: "Checklist de despliegue en la guía" }],
  },
  {
    id: "closure",
    title: "Entregar y dar soporte",
    steps: ["Entregar manuales y accesos por canal seguro; documentar pendientes y garantía.", "Registrar incidencias y validar su resolución; tramitar los pedidos nuevos como cambios."],
    approval: "El cliente firma el acta de conformidad o deja observaciones con fecha. Un rechazo no se registra como conformidad.",
    links: [{ href: "#documentos-del-proyecto", label: "Plantillas de documentos en la guía" }],
  },
] as const;

type StageId = (typeof stages)[number]["id"];
type Scenario = { id: string; title: string; context: string; examples: Record<StageId, string> };

export const scenarios: [Scenario, ...Scenario[]] = [
  {
    id: "website",
    title: "Sitio web para un taller",
    context: "Un taller quiere publicar sus servicios y recibir solicitudes de cita.",
    examples: {
      discovery: "El alcance incluye catálogo y formulario de cita; deja fuera los pagos en línea.",
      preparation: "Criterio: si falta un dato obligatorio, el formulario explica cómo corregirlo sin perder lo ya escrito.",
      delivery: "En la demo móvil, se envía una cita de prueba. El taller propone cambiar el texto de confirmación.",
      acceptance: "El cliente comprueba el envío en preproducción. Tras publicar, se verifica que la confirmación llega a un buzón de prueba.",
      closure: "El acta identifica la versión entregada; el manual indica cómo actualizar los horarios.",
    },
  },
  {
    id: "application",
    title: "Aplicación interna de inventario",
    context: "Una cooperativa quiere reemplazar una hoja compartida para registrar entradas y salidas.",
    examples: {
      discovery: "La prioridad es registrar movimientos por almacén; el alcance excluye la integración contable.",
      preparation: "Criterio: retirar una unidad de un lote sintético de diez deja nueve y registra quién lo hizo.",
      delivery: "La demo muestra un ingreso, una salida y el rechazo de una salida mayor al stock. QA adjunta los resultados.",
      acceptance: "El encargado compara saldos con un inventario de prueba. El líder técnico confirma que el respaldo se puede restaurar.",
      closure: "Se entrega el manual de conciliación y se pacta cómo reportar diferencias durante la garantía.",
    },
  },
  {
    id: "change",
    title: "Cambio en un sistema existente",
    context: "Una academia pide exportar la asistencia de su sistema actual.",
    examples: {
      discovery: "El equipo estima la exportación en CSV como solicitud de cambio. La academia decide antes de que se convierta en tarea.",
      preparation: "Criterio: solo coordinación exporta por mes y los registros de otros meses quedan fuera.",
      delivery: "Se revisa el permiso y se muestra un CSV de alumnos sintéticos. Un segundo formato queda para otra solicitud.",
      acceptance: "Coordinación coteja el CSV con la pantalla en preproducción. Tras publicar, se verifica que el registro habitual de asistencia sigue funcionando.",
      closure: "El equipo anota la versión publicada y actualiza el manual; si hay una incidencia posterior, se registra en un ticket.",
    },
  },
];

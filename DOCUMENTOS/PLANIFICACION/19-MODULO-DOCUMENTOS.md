# Módulo: Documentos y Recursos

[Implementación y evidencia](../IMPLEMENTACION/19-MODULO-DOCUMENTOS.md) · Revisado el 2026-12-14.

**Rutas** · `/dashboard/projects/[projectId]` → Documentos y `/portal/documents`.
**Acceso:** `super_admin`, `admin`, `collaborator` (internos) · `client` (solo visibilidad `client`)
**Backend:** `modules/docs` · prefijos `/doc-types` y `/project-docs`

---

## ¿Qué es?

Cada documento pertenece a un proyecto y cuenta con un título, un tipo y un estado. Puede incluir un resumen, una vista previa en Markdown, un enlace externo y un archivo adjunto. El equipo puede preparar un borrador desde plantilla, revisarlo y publicarlo. El cliente puede aprobar la entrega o solicitar cambios.

---

## Entidades

### `doc_types` — catálogo

| Campo | Descripción |
|---|---|
| `name` | Nombre único del tipo (Manual, Runbook, Contrato, SLA, Acta...) |
| `scope` | `public` · `private` · `both` — dónde puede usarse el tipo |
| `is_active` | Permite retirar un tipo sin borrarlo |

### `project_docs` — el documento

| Campo | Descripción |
|---|---|
| `project_id` / `doc_type_id` | A qué proyecto pertenece y de qué tipo es |
| `title` / `summary` | Identificación legible |
| `github_url` | Enlace externo opcional |
| `file_url` / `file_name` / `file_type` / `file_size` | Ruta de descarga y datos del archivo adjunto |
| `client_decision` / `client_decision_note` | Aprobación (`approved`) o solicitud de cambios (`changes_requested`) con su motivo |
| `client_decision_by` / `client_decision_at` | Autor y fecha de la decisión |
| `preview_md` | Vista previa en Markdown (máx. 4000 chars) sin salir de la plataforma |
| `visibility` | `internal` (solo equipo) · `client` (visible en el portal) |
| `status` | `draft` · `active` · `archived` |
| `enabled` | Interruptor rápido de visibilidad sin cambiar el estado |
| `created_by` / `updated_by` / `verified_by` / `verified_at` | Trazabilidad completa |

---

## Dónde se trabaja

| Vista | Ruta | Funciones |
|---|---|---|
| Proyecto → Documentos | `/dashboard/projects/[projectId]` | Preparar documentos desde plantilla, revisar y publicar textos, adjuntar un DOCX de hasta 10 MB, consultar su texto y descargar el original. |
| Documentos del portal | `/portal/documents` | Buscar en título, resumen y vista previa. Filtrar por proyecto y tipo, consultar un documento, aprobarlo o pedir cambios y descargar un dossier ZIP. |
| Configuración → Tipos de documento | `/dashboard/settings` | Consultar el catálogo y registrar tipos con nombre y alcance. |

La antigua ruta `/portal/resources` [redirige a Proyectos](../../PY-MK/frontend/next.config.ts#L54). El acceso anterior a `/dashboard/approvals` lleva a Formación → Validar. Las acciones sobre entregables están en la ficha del proyecto.

## Entrega y revisión

- El dossier reúne los documentos visibles con los filtros elegidos. Admite hasta 30 documentos y 50 MB de adjuntos. El índice incluye los enlaces externos.
- El cliente debe indicar un motivo de al menos cinco caracteres al solicitar cambios.
- Un archivo nuevo o un cambio de contenido reabre la decisión y conserva la versión previa.
- La API permite consultar por proyecto, estado y visibilidad. También dispone de operaciones para verificar un documento y cambiar `enabled`.

---

## Acciones disponibles

| Acción | super_admin | admin | collaborator | client |
|---|:---:|:---:|:---:|:---:|
| Listar tipos de documento | ✅ | ✅ | ✅ | ✅ |
| Crear / editar tipo de documento | ✅ | ❌ | ❌ | ❌ |
| Listar documentos internos | ✅ | ✅ | ✅ | ❌ |
| Listar documentos con `visibility=client` | ✅ | ✅ | ✅ | ✅ |
| Crear documento | ✅ | ✅ | ✅¹ | ❌ |
| Editar documento | ✅ | ✅ | ✅¹ | ❌ |
| Verificar documento | ✅ | ❌ | ❌ | ❌ |
| Activar / desactivar | ✅ | ✅ | ✅¹ | ❌ |

¹ El colaborador debe ser miembro del proyecto con `can_publish_docs`. Los documentos comerciales se reservan a administración.

---

## Reglas de negocio

1. **`visibility` es la frontera de seguridad.** Un documento `internal` jamás llega al portal del cliente; el filtro se aplica en el backend.
2. El cliente solo ve documentos de **sus propios proyectos** — doble filtro: proyecto y visibilidad.
3. Los documentos se archivan o desactivan, **nunca se borran**: el histórico del proyecto es parte del entregable.
4. `preview_md` está limitado a 4000 caracteres — es un resumen, no el documento completo.
5. Un documento en `draft` no se publica al cliente aunque su visibilidad sea `client`.
6. ~~La plataforma solo admite enlaces.~~ Desde 19-P-01 se pueden adjuntar archivos del proyecto y conservar enlaces externos. Cualquier PDF de terceros se enlaza a su fuente oficial.

---

## Conexión con otros módulos

- **12 — Proyectos:** todo documento cuelga de un proyecto
- **17 — Aprobaciones:** contrato de verificación y activación de documentos
- **35 — Operación de Ninja Dev:** preparación de documentos desde plantillas y acta de conformidad
- **14 — Portal Cliente:** consumo final por el cliente
- **20 — Configuración:** administración del catálogo `doc_types`

## 19-P-02 y 19-P-06 · Versiones y vigencia · 2026-12-14

Cada cambio de contenido, archivo o fecha de caducidad conserva el contenido anterior y reinicia la decisión y verificación. La administración puede consultar el historial y restaurar una copia como nueva versión en borrador interno. El equipo puede revisarla antes de volver a publicarla. La fecha incluye todo el día en Lima. El cliente consulta la versión pública y no decide sobre documentos vencidos. Si el documento cambió desde la lectura, se solicita recargar.

La migración `20261221_10` conserva los registros previos como versión 1, sin vencimiento. El historial comienza con la primera modificación posterior. Recuperar archivos anteriores depende de que sus originales permanezcan en el almacenamiento.

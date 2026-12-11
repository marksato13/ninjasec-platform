# Implementación — Módulo Documentos y Recursos

> Basado en: `PLANIFICACION/19-MODULO-DOCUMENTOS.md`
> Documentado retroactivamente: 2026-08-05 (módulo ya construido)

---

## Checklist de implementación

### Entidades

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Modelo `DocType` con `scope` (public/private/both) | ✅ | `db/models/doc_type.py` |
| 2 | Modelo `ProjectDoc` con visibility, status y enabled | ✅ | `db/models/project_doc.py` |
| 3 | Trazabilidad `created_by` / `updated_by` / `verified_by` | ✅ | `project_doc.py` |
| 4 | `preview_md` para vista previa sin salir de la app | ✅ | `project_doc.py` (máx. 4000 chars) |
| 5 | Enums `DocScope`, `DocVisibility`, `DocStatus` | ✅ | `db/models/enums.py` |

### Endpoints

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 6 | `GET /doc-types` abierto a roles autenticados | ✅ | `modules/docs/routers/router.py:55` |
| 7 | `POST` / `PUT /doc-types` solo super_admin | ✅ | `router.py:65` / `:90` |
| 8 | `GET /project-docs` con filtros project/status/visibility | ✅ | `router.py:114` |
| 9 | `POST` / `PUT /project-docs` con guard por membresía | ✅ | `router.py:160` / `:223` |
| 10 | `POST /project-docs/{id}/verify` solo super_admin | ✅ | `router.py:276` |
| 11 | `POST /project-docs/{id}/toggle` | ✅ | `router.py:324` |

### Filtrado de seguridad

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 12 | Cliente ve solo `visibility = client` | ✅ | `router.py` → `_get_client_profile` |
| 13 | Cliente ve solo documentos de sus proyectos | ✅ | doble filtro proyecto + visibilidad |
| 14 | Colaborador acota por `project_members` | ✅ | `router.py` → `_get_project_member` |

### Frontend

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 15 | `/portal/documents` con iconografía por tipo de archivo | ✅ | `(portal)/portal/documents/page.tsx` → `fileIcon()` |
| 16 | `/portal/resources` con filtros y modal de vista previa | ✅ | `(portal)/portal/resources/page.tsx` |
| 17 | Solo documentos `enabled` en el portal | ✅ | `resources/page.tsx` → `docs.filter(d => d.enabled)` |
| 18 | Fechas en formato `es-PE` | ✅ | ambas páginas → `toLocaleDateString("es-PE")` |
| 19 | Adjuntar DOCX y ver su texto desde Documentos del proyecto, con descarga original | ✅ | `components/docs/control-documento.tsx`, `lib/docx-preview.ts`, `lib/api/docs-api.ts` |

**Evidencia DOCX:** Playwright, Chromium a 390 px, con respuestas HTTP simuladas y un DOCX ficticio con una relación externa. Resultado: `uploads: 1`, `authenticatedGets: 3`, `externalRequests: 0`, `originalBytesEqual: true`, `invalidExtensionRejected: true`, `brokenPreviewFallback: true`, `legacyPreserved: true`, `noHorizontalOverflow: true`. El control mostró `0` botones sin `can_publish_docs`, `1` con permiso y `0` en solo lectura o para documentos archivados, deshabilitados o aprobados. Next.js: `Generating static pages using 13 workers (65/65)`; ESLint: salida 0. No se levantó un backend real para esta prueba de frontend.

---

## Pendientes detectados

| # | Pendiente | Prioridad | Detalle |
|---|-----------|-----------|---------|
| ~~19-P-01~~ | ~~**Upload real de archivos**~~ | — | ✅ **Resuelto 2026-08-08**: filesystem local persistente (`STORAGE_PATH`, volumen `uploads_data`) con descarga autenticada por FastAPI, aislamiento por organización, validación MIME y límite de 10 MB. `github_url` permanece sin cambios como alternativa válida. Tests E2E en `tests/test_file_storage.py` |
| 19-P-02 | Versionado de documentos | 🟡 Media | Editar pisa el contenido anterior; no hay historial de versiones |
| ~~19-P-03~~ | ~~Búsqueda de texto completo~~ | ✅ | El portal busca en título, resumen y vista previa de los documentos visibles y combina la consulta con proyecto y tipo. Verificados seis casos del filtro y ESLint de la página. |
| ~~19-P-04~~ | ~~Render real de Markdown~~ | — | ✅ **Resuelto 2026-12-02**: [`MarkdownSeguro`](../../PY-MK/frontend/src/components/ui/markdown-seguro.tsx) renderiza `preview_md` con elementos React en el control del documento y en el portal, sin dependencias nuevas. El HTML queda como texto; solo se enlazan `http:`, `https:` y `mailto:`. TypeScript y ESLint: salida 0. Prueba aislada del modal con Playwright a 390 px en ambos temas: página de 390 px sin desbordamiento y desplazamiento horizontal dentro del bloque de código. |
| ~~19-P-05~~ | ~~Descarga masiva del dossier del cliente~~ | — | ✅ ZIP con los documentos visibles al pulsar, respetando proyecto y tipo. Usa la descarga individual autorizada y un índice de enlaces HTTP(S), sin solicitar URLs externas. Conserva los adjuntos originales, limita el lote y comunica fallos sin descargar un dossier incompleto. |
| 19-P-06 | Fecha de caducidad documental | 🟢 Baja | Contratos y SLA vencen; nada lo vigila |

### Verificación de 19-P-05

El ZIP usa los documentos visibles al pulsar el botón. Relee el listado, solicita los adjuntos por identificador y conserva sus bytes. El índice registra enlaces HTTP(S) válidos y deja constancia de los documentos sin archivo ni enlace. El límite por dossier es de 30 documentos y 50 MB de adjuntos.

| Puerta | Resultado y evidencia |
|---|---|
| ZIP con datos sintéticos en Node | ✅ Pasó, código 0. `{"entries":["documento-1-igual.pdf","documento-2-igual.pdf","indice.txt"],"usedIds":[1,2],"originalsExact":true,"validLinkInIndex":true,"invalidLinksOmitted":2,"rejectsRevokedAttachment":true,"emptyRejected":true,"countLimitRejected":true,"byteLimitRejected":true}` |
| Portal compilado con Playwright y Chromium a 390 px | ✅ Pasó, código 0. `{"viewport":"390px","documentsUnderFilters":4,"originalsExact":true,"entries":["documento-1-igual.pdf","documento-2-igual.pdf","indice.txt"],"listRequests":4,"downloadRequests":[1,2,1,2],"zipDownloads":1,"invalidLinksOmitted":true,"externalRequests":0,"noZipAfter404":true,"noZipAfterListRevocation":true,"emptyButtonDisabled":true}` |
| Compilación del frontend con `NEXT_PUBLIC_API_URL=/api/v1 npm run build` | ✅ Pasó. `✓ Compiled successfully in 27.4s`, `Finished TypeScript in 44s` y `✓ Generating static pages using 13 workers (65/65) in 2.7s`. |
| ESLint de la página y el módulo ZIP con `--max-warnings 0` | ✅ Pasó, código 0 y salida vacía. |
| Gitleaks sobre el contenido en staging | ✅ Pasó. `INF no leaks found`. |
| Backend conectado al navegador | ⏭️ No se ejecutó. La prueba del portal interceptó la API con respuestas ficticias de listado y descarga individual. |

---

## Decisión de arquitectura a preservar

### Backend elegido (2026-08-08)

Se eligió **filesystem local persistente** en lugar de MinIO: el despliegue actual es de un solo nodo y no justifica otro servicio ni credenciales. Los archivos viven en el volumen Docker `uploads_data`; FastAPI autoriza cada descarga (rol, proyecto y tenant), por lo que Caddy conserva el proxy `/api/*` y no expone el volumen como directorio público. Si se escala a varios nodos, la interfaz `LocalStorage` es el punto de sustitución por almacenamiento de objetos.

**La plataforma no aloja archivos, aloja punteros.** Es una decisión correcta y consistente con el criterio del proyecto: evita duplicar versionado, no convierte a NinjaSec en un file server y mantiene la fuente de verdad donde el equipo ya trabaja.

`19-P-01` **no debe romper esa decisión.** Lo correcto es agregar el upload como *una opción más* (`file_url` propio) manteniendo `github_url` como camino preferente, no sustituirla.

⚠️ Aplica también a documentación de terceros: los datasheets de fabricantes se **enlazan a su URL oficial**, nunca se rehospedan. Ver [[29-MODULO-CATALOGO-EQUIPOS]].

### 19-P-03 · Estados de búsqueda y teclado (2026-12-10)

La ficha de Kaito y la verificación de Kage en 3187 cubrían carga y vacío a 390 y 1366 px. La vista de Documentos recupera `EmptyState` y añade orientación al filtrar sin coincidencias. Al activar «Limpiar filtros», el foco vuelve al buscador y se recuperan los documentos visibles.

| Decisión | Comprobación |
|---|---|
| Frontend Design: conservar la jerarquía y los tokens del portal mediante la primitiva existente. UI UX Pro Max: distinguir repositorio vacío de búsqueda sin resultados. | Chromium con datos sintéticos a 390 y 1440 px, claro y oscuro. En cada combinación se observaron carga, vacío y búsqueda sin resultados. Carga y vacío sin desborde. |
| Web Design Guidelines: botón nativo y foco visible. Emil: respuesta inmediata, sin animación añadida. Context7 (React): devolver foco mediante una referencia al input. | Tab desde el buscador pasa por ambos selectores y llega al botón con foco visible. Enter limpia, devuelve foco al buscador y recupera «Entrega simulada» en las cuatro combinaciones. |
| 14-P-06: conservar los datos previos tras un fallo transitorio y ocultarlos ante denegación. | `node --test tests/portal-documentos.mjs`: `ℹ pass 14`, `ℹ fail 0`. Incluye 503, 401, 403, revocación de catálogo y sesión expirada. |

Build, ESLint focalizado y `git diff --check` terminaron con código 0. Impeccable no figuraba entre las skills disponibles; la crítica de estados se apoyó en UI UX Pro Max y en la guía de interfaz. La verificación de errores y denegación se ejecutó con la suite de componentes.


#### Cierre de QA en Chromium · 19-P-03

- [x] Búsqueda y teclado. Tras escribir un filtro sin coincidencias y recorrer ambos selectores con Tab, «Limpiar filtros» recibe foco visible. Enter vacía el campo, le devuelve el foco y recupera la fila.
- [x] Refresco fallido. Con una fila visible, la reconexión del navegador tras vencer la caché provoca un 503 simulado. Aparece el aviso de datos anteriores, la fila permanece y el dossier se deshabilita. Enter sobre «Reintentar» obtiene un 200 y vuelve a habilitar el dossier.
- [x] Denegación. Una segunda reconexión recibe 403. El portal muestra la alerta, retira la fila, oculta «Reintentar» y mantiene bloqueado el dossier.

Chromium local, interfaz de 21f0e603fa7e66bea18a454c3b4e5e63106d3e43, puerto 3197, altura 900 px y datos sintéticos interceptados en Playwright. Se adelantó el reloj para vencer la caché. El control de permisos del backend queda fuera de esta prueba de interfaz. Cada combinación produjo cinco capturas. La carpeta local capturas-ninja-dev/ren-381-21f0e60 incluye el guion, la salida y las imágenes. Para reproducir, ejecutar node qa.cjs allí con QA_PW apuntando al módulo Playwright local y la preview activa.

Salida de la ejecución (código 0):

```text
PASS 390 light carga
PASS 390 light vacio
PASS 390 light búsqueda y retorno por teclado
PASS 390 light 503: aviso, fila conservada y dossier bloqueado
PASS 390 light 200: reintento por Enter recupera dossier
PASS 390 light 403: alerta, documento retirado y dossier bloqueado
PASS 390 dark carga
PASS 390 dark vacio
PASS 390 dark búsqueda y retorno por teclado
PASS 390 dark 503: aviso, fila conservada y dossier bloqueado
PASS 390 dark 200: reintento por Enter recupera dossier
PASS 390 dark 403: alerta, documento retirado y dossier bloqueado
PASS 1440 light carga
PASS 1440 light vacio
PASS 1440 light búsqueda y retorno por teclado
PASS 1440 light 503: aviso, fila conservada y dossier bloqueado
PASS 1440 light 200: reintento por Enter recupera dossier
PASS 1440 light 403: alerta, documento retirado y dossier bloqueado
PASS 1440 dark carga
PASS 1440 dark vacio
PASS 1440 dark búsqueda y retorno por teclado
PASS 1440 dark 503: aviso, fila conservada y dossier bloqueado
PASS 1440 dark 200: reintento por Enter recupera dossier
PASS 1440 dark 403: alerta, documento retirado y dossier bloqueado
```

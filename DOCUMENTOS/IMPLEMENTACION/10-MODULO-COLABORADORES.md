# Implementación — Módulo Colaboradores

> Basado en: `DOCUMENTOS/10-MODULO-COLABORADORES.md`  
> Fecha: Mayo 2026

---

## Checklist de implementación

### Vista Cards

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 1 | Avatar generado con iniciales y color por nombre | ✅ | `collaborators/page.tsx` → `<CollabAvatar />` |
| 2 | Nombre completo y email | ✅ | `collaborators/page.tsx` |
| 3 | Cargo (position_title) | ✅ | `collaborators/page.tsx` |
| 4 | Dot de disponibilidad en el avatar | ✅ | `collaborators/page.tsx` → dot colorido en la esquina |
| 5 | Borde izquierdo con color de disponibilidad | ✅ | `collaborators/page.tsx` → `borderLeft: 3px solid ${color}` |
| 6 | Skills expandibles con "+N más" | ✅ | `collaborators/page.tsx` → `expandedSkills` state |
| 7 | Badge de rol | ✅ | `collaborators/page.tsx` → `getRoleBadgeClass()` |

### Vista Tabla

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 8 | Columnas: Avatar, Nombre, Cargo, Seniority, Skills, Disponibilidad, Acciones | ✅ | `collaborators/page.tsx` |
| 9 | Skills resumidas (máx 2 + "+N") | ✅ | `collaborators/page.tsx` |

### Estados de disponibilidad (corregidos)

| # | Estado | Color | Implementado |
|---|--------|-------|-------------|
| 10 | `available` | 🟢 Verde | ✅ `var(--success)` |
| 11 | `busy` | 🔴 Rojo | ✅ `var(--danger)` (corregido — antes era warning/amarillo) |
| 12 | `partial` | 🟡 Amarillo | ✅ `var(--warning)` (agregado) |
| 13 | `off` | ⚫ Gris | ✅ `var(--muted)` (agregado) |

### Acciones por rol

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 14 | Ver directorio: todos (admin, collaborator) | ✅ | `sidebar.tsx` → grupo commercial, staffAllowed |
| 15 | Crear colaborador: solo admin/super_admin | ✅ | `collaborators/page.tsx` → `{isAdmin && <button>}` |
| 16 | Editar cualquier colaborador: admin/super_admin | ✅ | `collaborators/page.tsx` → `isAdmin` |
| 17 | Editar **solo el propio** perfil: collaborator | ✅ | `collaborators/page.tsx` → `isCollaborator && profile.user_id === currentUser?.id` |
| 18 | Eliminar: solo super_admin | ✅ | `collaborators/page.tsx` → `isSuperAdmin` |

### Filtros

| # | Requisito | Estado | Archivos |
|---|-----------|--------|----------|
| 19 | Filtro por disponibilidad (4 estados) | ✅ | `collaborators/page.tsx` → select con available/busy/partial/off |
| 20 | Filtro por seniority (dinámico) | ✅ | `collaborators/page.tsx` → `seniorityOptions` desde los perfiles |

---

## Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `backend/app/db/models/collaborator_profile.py` | Columnas nuevas `area: String(60) \| None` y `photo_url: String(500) \| None` |
| `backend/app/modules/collaborators/schemas/collaborator.py` | `CollaboratorRead/Update/Create` con `area`, `photo_url`, `portfolio_url` |
| `frontend/src/lib/api/collaborators.ts` | Tipo `CollaboratorProfile` + payloads de create/update con `area`, `photo_url`, `portfolio_url` |
| `frontend/src/app/(admin)/dashboard/collaborators/page.tsx` | `AVAIL_COLOR`/`AVAIL_LABEL` con 4 estados; `QK.collaborators()` en queryKey y setQueryData; `isCollaborator` constante; botón Editar visible para collaborator propio. **Nuevo:** carga `getUserCertifications()` y construye map `certsByUser[user_id]` — muestra count + 3 tags de certs en cada card. **Nuevo:** filtro por área (dropdown con valores únicos dinámicos). **Nuevo:** select de área en modal de edición (Operaciones/Comercial/Administración/Tecnología/Seguridad). **Nuevo:** input `photo_url`; si está set, `CollabAvatar` renderiza `<img>` en lugar de iniciales (con fallback `onError`) |

---

## Archivos de referencia (sin cambios)

| Archivo | Rol |
|---------|-----|
| `frontend/src/lib/api/collaborators.ts` | `getCollaborators()`, `updateCollaborator()`, `deleteCollaborator()` |
| `backend/app/modules/collaborators/routers/router.py` | `GET /collaborators`, `PATCH /collaborators/{id}`, `DELETE /collaborators/{id}` |

---

## Pendientes

| # | Pendiente | Razón |
|---|-----------|-------|
| ~~10-P-01~~ | ~~Campo "Área" (Operaciones, Administración, Comercial)~~ | ✅ **Implementado**: columna DB `area VARCHAR(60)` + schemas + select en form + filtro dinámico en el listado. Áreas seedeadas para los primeros 4 colaboradores |
| ~~10-P-02~~ | ~~Certificaciones en el perfil~~ | ✅ **Implementado**: `getUserCertifications()` cargado en background y agrupado por `user_id`. Cada card muestra contador en `card-meta` (con icono `Award`) + hasta 3 tags verdes con nombre de cert (+ "más" si hay más) |
| ~~10-P-03~~ | ~~Foto real del colaborador~~ | ✅ `photo_url` y `CollabAvatar` permiten imagen y respaldo con iniciales. La carga de archivos se completó en `10-P-05`. |
| ~~10-P-04~~ | ~~Collaborator podía editar cualquier perfil~~ | ✅ **Implementado** en sesión anterior |
| ~~10-P-05~~ | ~~Upload de imagen (vs URL externa)~~ | ✅ **Resuelto 2026-08-08**: el endpoint de foto usa el storage local común, valida JPG/PNG/WEBP hasta 5 MB y sirve la imagen con autorización de tenant. `photo_url` externo sigue aceptándose sin migración |
| ~~10-P-06~~ | ~~Migración Alembic para `area` y `photo_url`~~ | ✅ **Resuelto** (verificado 2026-08-06): `20260522_01_pending_schema_updates.py:33-36` agrega ambas columnas a `collaborator_profiles` |
| ~~10-P-07~~ | ~~Sin estado de error visible si falla la carga de colaboradores~~ | ✅ **Resuelto 2026-08-09**: `collaborators/page.tsx` ahora destructura `error` del `useQuery` principal y renderiza `{error && <p className="form-error">Error al cargar colaboradores</p>}`. |
| ~~10-P-08~~ | ~~Mostrar Carnalito y Carnalitos en el dashboard~~ | ✅ Implementado; ver evidencia del 2026-12-04 debajo. Textos visibles y accesibles del dashboard relativos al rol de cuenta, incluidas las etiquetas de sistema, conservando contratos y datos. Integrado en `945f197` (#333). |
| 10-P-09 | Evaluar el cambio de nombre técnico del rol | Pendiente de una decisión sobre el contrato de compatibilidad para integraciones, permisos, rutas y datos existentes. |
| ~~10-P-10~~ | ~~Directorio de Carnalitos profesional: filtros altos, dos CTA «Nuevo carnalito», vacío estrecho, «0 de 0» y modo Ninja Dev confuso~~ | ✅ El borrador de `feature/carnalitos-directorio` se integró en #374 (`497ebef`). Se conserva la evidencia del 2026-12-09. |
| ~~10-P-11~~ | ~~Ficha del directorio al crear un Carnalito~~ | ✅ #377 (`fe2f2ea`) incorpora las fichas de cuentas nuevas y existentes. Ver las pruebas de vinculación y repetición más abajo. |
| ~~10-P-12~~ | ~~Consultar el perfil completo de un Carnalito~~ | ✅ #395 (`1d1b741`) permite abrir la ficha desde tarjetas y tabla. Ver `PY-MK/frontend/tests/collaborator-profile.mjs`. |

### Evidencia de recuperación y verificación — 2026-12-04

Se recuperó el trabajo existente en `feature/dashboard-carnalitos`, basado en
`develop` (`80c203d`). El parche original
`%TEMP%/kage-carnalitos-recuperado-20261204.patch` coincide con los 24 archivos:
`git apply --reverse --check` terminó con código 0 y sin salida. La recuperación
solo añade esta evidencia; conserva intactos los 23 archivos de código del parche.
`lib/api/client.ts` y los controles de permisos permanecen reservados a Kage.

El alcance es el nombre visible: navegación, directorio, formularios, usuarios,
perfil del dashboard, proyectos, formación y etiquetas de configuración.
`collaborator`, `collaborators`, rutas, claves de permisos y contenido del usuario
se conservan. El cambio técnico de nombre sigue en 10-P-09. No incluye PR #332.

| Puerta | Estado | Evidencia o motivo |
| --- | --- | --- |
| Coincidencia del parche / diff | ✅ Pasó | `git apply --reverse --check` y `git diff --check`: salida vacía, código 0. |
| TypeScript | ✅ Pasó | `npx tsc --noEmit`: salida vacía; `TSC_EXIT=0`. |
| ESLint | ✅ Pasó | `npx eslint . --max-warnings 0`: salida vacía; `ESLINT_EXIT=0`. |
| Build | ✅ Pasó | `NEXT_PUBLIC_API_URL=/api/v1 npm run build`; salida real debajo. |
| npm audit | ✅ Pasó | `npm audit --audit-level=critical`: `found 0 vulnerabilities`, código 0. |
| Navegador: comprobaciones sintéticas | ✅ Pasó | Playwright MCP, servidor del checkout en `127.0.0.1:3129`, API interceptada; resultados debajo. |
| Script de navegador anterior | ❌ Falló | Selectores incorrectos: el estado vacío es un párrafo y la agrupación de usuarios no es un encabezado. Se corrigieron los selectores de la prueba, sin editar la UI. |
| Integración real / WebSocket | ⏭️ No se ejecutó | Docker inactivo; las respuestas HTTP fueron sintéticas. El WebSocket de alertas no fue simulado y registró el error inferior. |
| Backend pytest | ⏭️ No se ejecutó | Sin cambios backend; esta entrega comprueba exclusivamente textos de frontend. |
| npm ci | ⏭️ No se ejecutó | Se usó `node_modules` existente; instalación limpia queda al CI. |
| Gitleaks | ✅ Pasó | `gitleaks protect --staged --no-banner --redact`: `10:41AM INF 0 commits scanned.`, `10:41AM INF scanned ~13466 bytes (13.47 KB) in 485ms`, `10:41AM INF no leaks found`, `GITLEAKS_EXIT=0`. |
| Semgrep | ⏭️ No se ejecutó | Ejecutable no disponible localmente; queda al CI. |
| Trivy fs | ⏭️ No se ejecutó | Ejecutable no disponible localmente y Docker inactivo; queda al CI. |

Salida real de build (extracto):

```text
> ninjasec-frontend@0.1.0 build
> next build
▲ Next.js 16.4.6 (Turbopack)
✓ Running next.config.ts took 78ms
  Creating an optimized production build ...
✓ Compiled successfully in 4.8s
  Running TypeScript ...
  Finished TypeScript in 9.3s ...
  Collecting page data using 13 workers ...
✓ Generating static pages using 13 workers (65/65) in 3.0s
  Finalizing page optimization ...
BUILD_EXIT=0
```

Prueba de navegador: sesión ficticia y respuestas interceptadas para `auth/me`,
`navigation/me`, `navigation/config`, `module-access/me`, `users` y listas vacías
en los demás endpoints HTTP. No se usaron credenciales reales ni se enviaron
formularios. Se abrió el directorio vacío y su diálogo de creación; se filtró
Usuarios por «Carnalito» y se comprobó que el valor seguía siendo `collaborator`.
El usuario sintético `Texto literal: Colaborador de prueba` permaneció intacto.
En Menús se comprobó el checkbox accesible `Carnalitos para Carnalito`, marcado,
y la ruta `/dashboard/collaborators`. El perfil móvil mostró «Carnalito».

Resultados reales de Playwright MCP:

```json
{"directory":true,"sidebarPathUnchanged":true,"creationDialog":true,"usersRoleFilter":true,"roleValueUnchanged":true,"userTextUnchanged":true,"serverMenuLabel":true,"ariaLabel":true,"viewport":"1280x900","synthetic":true}
{"profileRole":"Carnalito","oldRoleLabelCount":0,"viewport":"390x844","synthetic":true}
```

Fallos de los selectores del script anterior (resueltos en la comprobación):

```text
TimeoutError: locator.waitFor: Timeout 15000ms exceeded.
  - waiting for getByRole('heading', { name: 'Ningún carnalito por aquí' }) to be visible
TimeoutError: locator.waitFor: Timeout 30000ms exceeded.
  - waiting for getByRole('heading', { name: 'Carnalitos', exact: true }) to be visible
```

Límites observados, no declarados como aprobados:

```text
failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: El sistema no puede encontrar el archivo especificado.
[ERROR] WebSocket connection to 'ws://127.0.0.1:3129/api/v1/alerts/ws' failed: Error during WebSocket handshake: net::ERR_INVALID_HTTP_RESPONSE
```

Las pruebas sintéticas no validan autorización, aislamiento, persistencia ni
operaciones CRUD reales; tampoco cubren todas las pantallas modificadas.
El merge requiere CI y autorización humana. No se activaron despliegues.

### Evidencia 10-P-10: directorio de Carnalitos — 2026-12-09

Rama `feature/carnalitos-directorio` desde `develop` `d72e40b`. Solo frontend:
`app/(admin)/dashboard/collaborators/page.tsx`, el módulo reutilizable
`components/directorio/directorio.module.css` y la prueba
`qa/e2e/dashboard/carnalitos.spec.ts`. `CollaboratorForm`, API, permisos y
backend sin cambios.

Qué cambia y de qué skill sale cada decisión:

| Skill invocada | Decisión | Prueba |
| --- | --- | --- |
| impeccable (polish, modo Operate) | Cabecera compacta con resumen «N en el equipo · M disponibles»; un único CTA «Nuevo carnalito»; sin etiqueta «Admin» sobre el título; sin barra lateral de color en la tarjeta; «Eliminar» en variante destructiva suave | `carnalitos.spec.ts`: un solo botón «Nuevo carnalito» con equipo, vacío y filtros |
| ui-ux-pro-max (ux: empty state, no results, chips) | Vacío del equipo, sin resultados y error son estados distintos; «sin resultados» ofrece «Limpiar filtros» y no crear; chips de filtro como `<button>` con nombre accesible y salto de línea | Pruebas de vacío (ancho completo, sin «0 de 0», sin filtros), error (alerta + Reintentar, sin contador) y sin coincidencias |
| ui-ux-pro-max (color) | Se descartó la paleta «Matrix» propuesta para ciberseguridad: rompe la identidad Ninja Tech. Se usan los tokens del panel en los cinco temas | Contraste medido ≥ 4.5:1 en claro, oscuro, Ninja Dev y Ninja Sec (tabla debajo) |
| emil-design-eng | Filtrar no anima tarjetas (acción frecuente); una entrada única con `@starting-style` de 220 ms y presión 0.97 en chips; con movimiento reducido solo opacidad y sin barrido del esqueleto | Captura 390 px con `reducedMotion: reduce` sin desborde ni errores |
| (diagnóstico propio) | Con modo Ninja Sec/Dev activo, nota «el modo no filtra el directorio»; en móvil los selectores se pliegan tras «Filtros (n)» | Prueba móvil 390 px: `aria-expanded`, contador de filtros, chip y sin scroll horizontal |

| Puerta | Estado | Evidencia o motivo |
| --- | --- | --- |
| TypeScript | ✅ Pasó | `npx tsc --noEmit -p .`: salida vacía, código 0. |
| ESLint | ✅ Pasó | `npx eslint . --max-warnings 0`: salida vacía, código 0. |
| Build | ✅ Pasó | `NEXT_PUBLIC_API_URL=/api/v1 BACKEND_INTERNAL_URL=http://127.0.0.1:8125 npm run build`: `├ ○ /dashboard/collaborators` en la tabla de rutas. |
| Playwright `carnalitos.spec.ts` | ✅ Pasó | `5 passed (26.2s)` contra `http://127.0.0.1:3240`. La primera versión falló dos veces (localizador de cabecera ambiguo; `429` por cinco logins seguidos): se corrigió el localizador y se pasó a un único login con `storageState`. |
| Matriz visual | ✅ Pasó | 30 capturas: claro, oscuro y Ninja Dev × 390 y 1440 px × semilla, equipo, vacío, error y filtrado; `desborde=0 errores=0` en las 30. |
| Detector impeccable | ✅ Pasó | `impeccable detect --json` sobre los dos archivos de UI: `[]`. |
| Backend pytest | ⏭️ No se ejecutó | Sin cambios de backend. |
| Semgrep / Trivy | ⏭️ No se ejecutó | Quedan al CI. |

Contraste medido en navegador (texto sobre su fondo compuesto):

```text
light     {"resumen":6.41,"contador":6.41,"chip":14.91,"limpiar":5.17,"control":15.97,"disponibilidad":17.13,"primario":6.7,"eliminar":5.28}
dark      {"resumen":6.39,"contador":6.39,"chip":13.71,"limpiar":5.02,"control":14.97,"disponibilidad":15.76,"primario":5.17,"eliminar":6.78}
ninja-dev {"resumen":7.66,"contador":7.66,"chip":12.38,"limpiar":6.64,"control":14.57,"disponibilidad":15.35,"primario":6.76,"eliminar":6.65}
ninja-sec {"resumen":8.16,"contador":8.16,"chip":12.85,"limpiar":10.03,"control":15.34,"disponibilidad":16.18,"primario":9.17,"eliminar":6.67}
```

Entorno: Postgres 16 desechable en contenedor `carnalitos-qa-pg` (tmpfs,
`127.0.0.1:5440`), backend en `127.0.0.1:8125` con la semilla de desarrollo y
`LOGIN_RATE_LIMIT_MAX=1000` como en el e2e del CI. Los estados vacío, error y
filtros se fijan interceptando solo GET de `/collaborators/`; ninguna prueba
crea, edita ni borra. No se tocó la pila local `ninjasec-*`.

Fuera de alcance, observado: en 390 px la barra superior compartida ocupa unos
250 px antes del contenido; es del shell del panel, no de esta vista.

## 10-P-11 · Ficha del directorio al crear un Carnalito

Sobre develop 6d43830, la reproducción sintética confirmó un usuario en
Usuarios, cero fichas coincidentes en Ninja Dev y una membresía de proyecto
intacta. El GET del directorio parte de perfiles y el alta de usuario no
creaba el perfil. #374 cubrió la interfaz general del directorio.

Kage: ficha mínima transaccional en alta; POST de vinculación legado
serializado por usuario, con filtro por organización y línea y respuesta
200 para un reintento. Sin otra cuenta ni nuevas asignaciones. Área sin
clasificar hasta edición. Flujos: selector etiquetado de cuentas ya
existentes, con Web Design Guidelines. QA: cobertura con dos organizaciones,
reintento y conservación de membresía.

Verificación local: `48 passed in 67.99s (0:01:07)` en alta, directorio,
skills y filtro por línea. TypeScript y ESLint focalizado pasaron con código
0. Gitleaks: `no leaks found`. QA de navegador y concurrencia PostgreSQL
no ejecutados en este corte.

El backfill 20261221_06 crea las fichas mínimas de cuentas existentes
antes de la primera consulta del directorio. Conserva perfiles previos y
no elimina fichas al bajar la revisión. Cambiar el rol a Carnalito
asegura la ficha en la misma transacción. El área de una ficha mínima se
completa desde el directorio.

Pasó `14 passed in 5.73s`: primera consulta GET en dos organizaciones
sin intervención manual, repetición estable, perfil previo intacto y
cambio de rol repetido con una ficha. PostgreSQL 16 desechable:
`PASS PostgreSQL 16: dos organizaciones, una ficha por cuenta, ficha anterior intacta, IDs estables tras repetir.`
TypeScript y ESLint focalizado pasaron. No se ejecutó navegador.

### 10-P-10 · Revisión de interacción del 2026-12-10

Frontend Design y Web Design Guidelines: ocho etiquetas nativas permanecen visibles aunque el campo contenga un valor. UI UX Pro Max: se conservan los controles nativos y su orden de teclado. Emil: Escape devuelve el foco al botón Editar mediante el Modal existente. Antes, los controles dependían de aria-label, placeholders o de la opción seleccionada.

La comparación se hizo en Chromium con respuestas sintéticas, antes y después, a 390 y 1440 px en claro y oscuro. En cada combinación se abrió el formulario nuevo y el de edición, Escape devolvió el foco tras editar, cancelar la confirmación de borrado evitó la mutación y se comprobó el filtro. El backend desechable A/B quedó reservado al responsable de QA.

```text
PASS collaborators 390 light después crear, editar, Escape, cancelar borrado y filtros
PASS collaborators 390 dark después crear, editar, Escape, cancelar borrado y filtros
PASS collaborators 1440 light después crear, editar, Escape, cancelar borrado y filtros
PASS collaborators 1440 dark después crear, editar, Escape, cancelar borrado y filtros
```

Pasaron el build (65/65 páginas) y ESLint focalizado (código 0). La prueba con servicios simulados cubre presentación e interacción; la persistencia de altas, edición y borrado en el lote real corresponde a la prueba independiente de QA. Impeccable no estaba disponible; se usó la guía de interfaz y la inspección de capturas para la crítica.

### 10-P-12 · Consultar el perfil completo de un Carnalito · 2026-12-13

- [x] Abrir la ficha en modo lectura desde tarjetas o tabla. La selección se hace por identificador para distinguir homónimos. Se conservan los controles de edición según el rol.
- [x] Mostrar cargo, disponibilidad, área, experiencia, biografía y habilidades. Distinguir las aprobadas y mostrar todas las certificaciones visibles con emisor y vigencia. Diferenciar la falta de datos, la carga y el error.
- [x] Aplicar la guía Frontend Design al diálogo existente con jerarquía de lectura, foco inicial en el nombre y retorno al botón al cerrar con Escape. No se añaden consultas ni se muestran archivos, códigos de credencial o enlaces privados.

✅ Pasaron la suite Node en el frontend, ESLint de los tres archivos de código, TypeScript y por separado `pytest -q tests/test_carnalitos_ficha.py` con SQLite temporal.

```text
✔ la ficha es de lectura y distingue las habilidades aprobadas de las declaradas (21.0345ms)
✔ muestra todas las certificaciones, con vigencia y sin datos privados (5.3359ms)
✔ la ficha sin datos distingue el vacío de carga y error (6.6744ms)
ℹ tests 47
ℹ pass 47
ℹ fail 0
ℹ skipped 0
SUITE_EXIT=0
ESLINT_EXIT=0
TSC_EXIT=0
======================== 4 passed, 2 warnings in 5.93s ========================
PYTEST_EXIT=0
```

✅ Chrome con dos homónimos ficticios de identificadores 27 y 8, directorio y diálogo reales y componentes auxiliares simulados. Se comprobó Tab, Escape, foco al volver, acciones por rol y ausencia de desborde.

```text
320 light collaborator tarjetas y tabla OK
320 light admin tarjetas y tabla OK
320 light super_admin tarjetas y tabla OK
320 dark collaborator tarjetas y tabla OK
320 dark admin tarjetas y tabla OK
320 dark super_admin tarjetas y tabla OK
390 light collaborator tarjetas y tabla OK
390 light admin tarjetas y tabla OK
390 light super_admin tarjetas y tabla OK
390 dark collaborator tarjetas y tabla OK
390 dark admin tarjetas y tabla OK
390 dark super_admin tarjetas y tabla OK
1440 light collaborator tarjetas y tabla OK
1440 light admin tarjetas y tabla OK
1440 light super_admin tarjetas y tabla OK
1440 dark collaborator tarjetas y tabla OK
1440 dark admin tarjetas y tabla OK
1440 dark super_admin tarjetas y tabla OK
Peticiones []
```

⏭️ No se usaron cuentas reales ni producción. La prueba de navegador no conecta el servicio de certificaciones.

# Módulo: Habilidades y Certificaciones

[Checklist y evidencia](../IMPLEMENTACION/21-MODULO-SKILLS-CERTIFICACIONES.md) · Revisión del 2026-12-14 en `5ec0a0f`. La escala de habilidades se documenta en 21-P-06.

**Rutas** · `/dashboard/formacion` (declaración, validación y desarrollo del equipo) y `/dashboard/collaborators` (directorio).
**Acceso:** El equipo declara sus competencias. La validación depende del tipo de registro y los permisos efectivos.
**Backend** · `modules/skills`, `modules/certifications`, `modules/growth` y `modules/study`.

---

## ¿Qué es?

Inventario de capacidades del equipo. Registra qué sabe hacer cada colaborador y qué certificaciones acredita, **con verificación explícita** para que el dato sea confiable frente a un cliente.

Responde a dos preguntas operativas reales:
- ¿A quién asigno esta revisión de FortiGate?
- ¿Puedo demostrarle al cliente que quien audita su red está certificado?

---

## Dónde se trabaja

| Vista | Uso |
|---|---|
| [Formación](../../PY-MK/frontend/src/app/%28admin%29/dashboard/formacion/page.tsx#L45) | «Mis certificaciones» permite registrar acreditaciones y adjuntar certificados en PDF. «Mis skills» recoge las habilidades y el nivel declarado. |
| `/dashboard/formacion?tab=validar` | Validación de habilidades y certificaciones. [La antigua ruta `/dashboard/approvals`](../../PY-MK/frontend/next.config.ts#L51) redirige aquí. |
| Formación → Equipo y Niveles | Matriz de capacidades por persona o habilidad y seguimiento del nivel del colaborador. |
| Formación → Tecnologías y Rutas de estudio | Fichas por tecnología, filtros por línea y seguimiento de módulos. El avance propio también aparece en [Mi perfil del portal](../../PY-MK/frontend/src/app/%28portal%29/portal/profile/page.tsx#L8). |
| `/dashboard/collaborators` | Filtro de colaboradores que reúnen todas las habilidades seleccionadas. |
| `/portal/projects/[projectId]` | [Certificaciones vigentes y validadas](../../PY-MK/frontend/src/app/%28portal%29/portal/projects/%5BprojectId%5D/page.tsx#L51) de quienes integran el proyecto. |

## Entidades

### `skills` — catálogo global

| Campo | Descripción |
|---|---|
| `name` | Nombre único de la habilidad |
| `category` | Agrupador (redes, seguridad, desarrollo, cloud...) |
| `is_active` | Retiro lógico del catálogo |

### `user_skills` — la declaración

| Campo | Descripción |
|---|---|
| `user_id` / `skill_id` | Quién declara qué |
| `level` | La pantalla ofrece cinco valores, de «Lo conozco» a «Referente». La API admite texto y la interfaz conserva los valores anteriores. |
| `status` | `pending` · `approved` · `rejected` |
| `verified_by` / `verified_at` | Sello de verificación |

### `user_certifications` — la acreditación

| Campo | Descripción |
|---|---|
| `name` | Nombre de la certificación (CCNA, CEH, ISO 27001 LA...) |
| `issuer` | Entidad emisora (Cisco, EC-Council, PECB...) |
| `credential_id` | Código verificable de la credencial |
| `url` | Enlace de validación pública |
| `issued_at` / `expires_at` | Vigencia |
| `status` | `pending` · `approved` · `rejected` |
| `verified_by` / `verified_at` | Sello de verificación |

---

### Dos escalas diferentes

El **nivel de una habilidad** describe el dominio declarado de una tecnología. La escala 21-P-06 usa 1 (lo conozco), 2 (lo uso con ayuda), 3 (lo uso solo), 4 (lo enseño) y 5 (referente). Si se indica un nivel, la API admite uno de esos valores o una equivalencia del catálogo. La lectura normaliza etiquetas conocidas, conserva las ambiguas hasta la elección de la persona y deja sin nivel lo no declarado. Cambiar una competencia aprobada exige nueva validación. Cambiar solo su representación conserva la aprobación.

El **nivel del colaborador** reconoce el progreso acumulado (21-P-08, #216). El [baremo](../../PY-MK/backend/app/core/niveles.py#L34) distingue Practicante, Colaborador, Especialista, Referente y Líder técnico. Suma tareas, habilidades, módulos y certificaciones validados por otra persona.

## Ciclo de vida

```
Colaborador declara  →  status = pending  →  persona autorizada revisa
                                                    │
                                    ┌───────────────┴───────────────┐
                                approved                        rejected
                                    │                               │
                    visible en directorio             no visible, queda el registro
                    y en cara al cliente
```

---

## Funcionalidades

- Catálogo de skills reutilizable con categorías
- Declaración desde «Mis skills» y «Mis certificaciones» en Formación
- Certificaciones con `credential_id` y URL de validación — el cliente puede comprobarlas por su cuenta
- Control de vigencia mediante `issued_at` / `expires_at`
- Revisión centralizada en Formación → Validar

---

## Acciones disponibles

| Acción | super_admin | admin | collaborator | client |
|---|:---:|:---:|:---:|:---:|
| Ver catálogo de skills | ✅ | ✅ | ✅ | ❌ |
| Crear skill en el catálogo por API | ✅ | ✅ | ✅ | ✅ |
| Declarar skill propia | ✅ | ✅ | ✅ | ❌ |
| Editar skill propia | ✅ | ✅ | ✅ | ❌ |
| **Verificar skill** | ✅ | ❌ | ❌ | ❌ |
| Declarar certificación propia | ✅ | ✅ | ✅ | ❌ |
| **Verificar certificación** | ✅ | Con capacidad | ❌ | ❌ |
| Ver skills aprobadas del equipo | ✅ | ✅ | ✅ | ⏳ |

~~El portal aún no mostraba certificaciones del equipo asignado.~~ La ficha de proyecto incorporó las certificaciones vigentes en 21-P-04 (#44). La fila de habilidades del equipo tiene un alcance distinto.

---

## Reglas de negocio

1. **Declarar no es acreditar.** Una declaración nace en `pending`. Las habilidades las valida `super_admin`. Las certificaciones exigen `training.verify_certifications`. La función de instructor requiere `training.instructor` por separado.
2. Nadie verifica lo propio, ni siquiera el `super_admin` — la acción queda registrada con autor.
3. Una skill o certificación `pending` o `rejected` **no aparece** en el directorio de colaboradores.
4. Cambiar el nivel de una habilidad aprobada devuelve su estado a `pending`. Reenviar el mismo valor conserva la validación (21-P-01).
5. La vigencia se calcula al consultar. Una certificación aprobada y vencida muestra `effective_status = expired` y conserva el estado histórico de aprobación. Una rechazada sigue figurando como rechazada (21-P-02).
6. `credential_id` y `url` son el respaldo verificable — sin ellos la certificación vale como declaración, no como prueba.

---

## Conexión con otros módulos

- **10 — Colaboradores:** muestra las capacidades aprobadas
- **17 — Aprobaciones:** seguimiento de las verificaciones en Formación → Validar
- **06 — Revisiones:** insumo para asignar el revisor idóneo
- **12 — Proyectos:** insumo para armar el equipo

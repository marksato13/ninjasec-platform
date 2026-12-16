# Estructura del repositorio

1. Copia `comprobar_estructura.py` y `estructuras.json` juntos en `plantillas-repo/` del repositorio de destino. No necesitan la aplicación ni paquetes externos.
2. Copia `ninjatech.ejemplo.json` como `ninjatech.json` en la raíz. Usa `version: 1` y elige en `template` uno de los códigos de `templates` en `estructuras.json`. Cada excepción en `omitted` debe indicar el `path` exacto de una carpeta obligatoria (con `/` final) y un `reason` con al menos cinco letras o cifras. Si no hay excepciones, usa `"omitted": []`. No incluyas datos de clientes, personas ni enlaces.
3. Desde la raíz del repositorio de destino, ejecuta `python plantillas-repo/comprobar_estructura.py .` con Python 3.11 o superior. Para usarlo en GitHub Actions, copia `estructura.yml.ejemplo` a `.github/workflows/estructura.yml` en el destino.

Se revisan las carpetas obligatorias de todas las fases. Deben ser directorios reales y sus nombres deben coincidir exactamente, incluidas mayúsculas y minúsculas. El validador rechaza los enlaces simbólicos y las uniones. Para conservar una carpeta vacía en Git, añade un archivo versionado.

Si el proyecto vive en una subcarpeta, conserva `ninjatech.json` en la raíz del repositorio e indica la ruta relativa en `root`, con `/` final. Si omites `root`, las carpetas se buscan desde la raíz del repositorio. Cada componente de `root` debe ser una carpeta real dentro del repositorio. Las rutas de `omitted` se escriben tal como aparecen en el catálogo, sin el prefijo.

Por ejemplo, [el manifiesto de py-00](../../ninjatech.json) usa `"root": "PY-MK/"` y justifica dos excepciones documentales. Desde la raíz del repositorio, `python -B PY-MK/plantillas-repo/comprobar_estructura.py .` comprueba que existan `PY-MK/backend/app/`, `PY-MK/backend/tests/` y `PY-MK/frontend/`.

Cada archivo JSON tiene un límite de 256 KiB. El catálogo se valida completo: cada plantilla debe listar rutas de carpeta válidas y sin repetir.

Salidas: `0` si todas las carpetas están presentes o justificadas, `1` si falta alguna carpeta utilizable y `2` si el manifiesto o el catálogo no se pueden validar.

Si cambia el catálogo original, regenera `estructuras.json` desde la raíz de este repositorio con `python -B PY-MK/backend/scripts/generar_estructuras.py` y distribuye la copia actualizada.

## Avance de cada etapa desde GitHub

NinjaTech mide el % de cada etapa con los **hitos** (milestones) del repositorio: issues cerrados entre issues totales. Opcionalmente, `etapas` en `ninjatech.json` dice qué hito mide cada etapa (claves: `diagnostico`, `planificacion`, `implementacion`, `transferencia`, `acompanamiento`):

```json
"etapas": { "implementacion": { "hito": "Desarrollo" } }
```

Sin `etapas`, se usa el hito cuyo título coincide con el nombre de la etapa en el proyecto (sin tildes ni mayúsculas). La lectura la hace la GitHub App de NinjaTech, de solo lectura, desde el botón «Sincronizar con GitHub» del proyecto. Lo que un admin pone a mano sigue ganando.

## Mis tareas

En la raíz de `ninjatech.json`, combina `tareas` con `etapas` si también sincronizas hitos.

```json
{
  "tareas": {
    "habilitadas": true,
    "etiqueta_en_curso": "En curso",
    "ramas": { "44": "chore/44-piloto-mis-tareas" }
  }
}
```

- Solo el booleano `true` habilita la lectura de las asignaciones del usuario vinculado.
- Si omites `etiqueta_en_curso`, se busca «En curso». Para usar otra etiqueta, escribe su nombre completo, por ejemplo `"In progress"`. Se ignoran mayúsculas y espacios exteriores. El validador rechaza valores vacíos, de solo espacios o de otro tipo. Si el lector recibe uno de esos valores en un manifiesto sin validar, desactiva la detección.
- Un issue abierto con la etiqueta se muestra en curso. Los demás abiertos figuran pendientes. Un cierre siempre prevalece y solo los cierres suman al avance del hito. No se consulta el campo Status de GitHub Projects.
- `ramas` es opcional. Cada clave es un número de issue como texto y el valor es el nombre de su rama, de hasta 200 caracteres.

La integración solo lee GitHub. Puedes comprobar los tres estados con un issue de prueba asignado a tu cuenta, primero sin etiqueta, luego con ella y finalmente cerrado.

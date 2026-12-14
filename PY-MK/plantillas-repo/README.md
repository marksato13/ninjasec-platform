# Estructura del repositorio

1. Copia `comprobar_estructura.py` y `estructuras.json` juntos en `plantillas-repo/` del repositorio de destino. No necesitan la aplicación ni paquetes externos.
2. Copia `ninjatech.ejemplo.json` como `ninjatech.json` en la raíz. Usa `version: 1` y elige en `template` uno de los códigos de `templates` en `estructuras.json`. Cada excepción en `omitted` debe indicar el `path` exacto de una carpeta obligatoria (con `/` final) y un `reason` con al menos cinco letras o cifras. Si no hay excepciones, usa `"omitted": []`. No incluyas datos de clientes, personas ni enlaces.
3. Desde la raíz del repositorio de destino, ejecuta `python plantillas-repo/comprobar_estructura.py .` con Python 3.11 o superior. Para usarlo en GitHub Actions, copia `estructura.yml.ejemplo` a `.github/workflows/estructura.yml` en el destino.

Se revisan las carpetas obligatorias de todas las fases. Deben ser directorios reales y sus nombres deben coincidir exactamente, incluidas mayúsculas y minúsculas: no se siguen enlaces simbólicos ni uniones. Git no guarda carpetas vacías; añade un archivo versionado si necesitas conservar una.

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

`tareas` habilita que el panel de NinjaTech muestre a cada persona los issues del
repositorio que tiene asignados. Es opcional y va en la raíz de `ninjatech.json`:

```json
"tareas": {
  "habilitadas": true,
  "ramas": { "44": "chore/44-piloto-mis-tareas" }
}
```

`habilitadas` es obligatorio y booleano: sin él, o en `false`, no se leen issues.
`ramas` es opcional y dice qué rama trabaja cada issue; la clave es el número del
issue como texto y el valor, un nombre de rama de hasta 200 caracteres. Solo se
devuelven los issues asignados a la persona que mira, y la lectura es de solo lectura.

Las dos claves conviven: un repositorio puede declarar `tareas` y `etapas` a la vez.

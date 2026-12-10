# Piloto local de Alianzas

La demo usa el login y la validación de usuario del backend Ninja Tech,
con una base SQLite temporal sembrada al inicio. Solo escucha en loopback.
El navegador utiliza el token de sesión; el servidor resuelve el perfil
desde ProjectMember, por ID del usuario autenticado y organización del
proyecto. Las entregas y liquidaciones aún son fixtures de solo lectura.

Abrir http://127.0.0.1:8947/alianzas?proyecto=A . Usar
wimiline@example.test o qa@example.test, con la contraseña sintética
Alianzas-Local-2026! . A y B tienen enlaces directos. Cerrar sesión y
entrar con el otro perfil en la misma pestaña para comprobar el cambio.
La sesión de la pestaña se conserva al recargar.

WIMILINE ve A y B. QA ve solo la entrega compartida y su liquidación en A.
Finanzas puede inspeccionar ambos proyectos con finanzas@example.test.
externo@example.test autentica pero carece de membresías.

Para arrancar desde PILOTO-ALIANZAS, con dependencias del backend instaladas,
añadir ../PY-MK/backend al PYTHONPATH y ejecutar python -B servidor.py.
Para la prueba visual ejecutar python -B test_portal_local.py con Edge
y Playwright instalados.

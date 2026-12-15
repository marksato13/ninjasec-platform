/**
 * Rutas de archivos servidos por el backend.
 *
 * El backend devuelve la clave de un archivo como ruta absoluta de su propio
 * host (`/uploads/...`). Cuando el frontend habla con la API por un camino
 * relativo (`/api/v1`) esa ruta ya es correcta tal cual; cuando la API vive en
 * otro origen, hay que anteponérselo o el navegador la buscaría en el origen
 * del frontend y daría 404.
 */
export function resolverUrlArchivo(ruta?: string | null): string | null {
  if (!ruta) return null;
  if (ruta.startsWith("http://") || ruta.startsWith("https://")) return ruta;
  if (!ruta.startsWith("/")) return ruta;

  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "";
  if (apiBase.startsWith("http://") || apiBase.startsWith("https://")) {
    try {
      return `${new URL(apiBase).origin}${ruta}`;
    } catch {
      return ruta;
    }
  }
  return ruta;
}

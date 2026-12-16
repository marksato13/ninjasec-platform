/** Temas disponibles. Los colores de cada uno viven en globals.css. */
export const THEME_KEY = "ninjasec_theme";

export type ThemeId = "dark" | "light" | "ninja-sec" | "ninja-dev" | "medianoche";

export type ThemeOption = {
  id: ThemeId;
  label: string;
  hint: string;
  /** Fondo, superficie y acento, para la muestra del menu. */
  swatch: [string, string, string];
  scheme: "dark" | "light";
};

export const THEMES: ThemeOption[] = [
  { id: "dark", label: "Oscuro", hint: "El de siempre", swatch: ["#060D18", "#0F1E35", "#0098E0"], scheme: "dark" },
  { id: "light", label: "Claro", hint: "Para oficinas con mucha luz", swatch: ["#F8FAFC", "#FFFFFF", "#007DB8"], scheme: "light" },
  { id: "ninja-sec", label: "Ninja Sec", hint: "Azul marino y cian del logo", swatch: ["#050B1A", "#0B1630", "#00B0F8"], scheme: "dark" },
  { id: "ninja-dev", label: "Ninja Dev", hint: "Índigo y violeta", swatch: ["#0A0820", "#16113A", "#A78BFA"], scheme: "dark" },
  { id: "medianoche", label: "Alto contraste", hint: "Texto blanco, bordes marcados", swatch: ["#010409", "#0A0F1C", "#5ECAFD"], scheme: "dark" },
];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

export function readStoredTheme(): ThemeId | null {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    return isThemeId(stored) ? stored : null;
  } catch {
    return null;
  }
}

// Se conserva en memoria incluso si el navegador bloquea el almacenamiento.
let personalTheme: ThemeId = "dark";

function displayTheme(id: ThemeId) {
  const option = THEMES.find((t) => t.id === id) ?? THEMES[0];
  document.documentElement.dataset.theme = option.id;
  document.documentElement.style.colorScheme = option.scheme;
  return option.id;
}

/** El modo cambia la apariencia hasta salir de la línea o elegir un tema a mano. */
export function applyLineTheme(id: "ninja-sec" | "ninja-dev") {
  // Respeta la elección de alto contraste en todas las líneas.
  if (personalTheme === "medianoche") return;
  displayTheme(id);
  return () => {
    displayTheme(personalTheme);
  };
}

export function applyTheme(id: ThemeId, persist: boolean) {
  personalTheme = displayTheme(id);
  if (!persist) return;
  try {
    window.localStorage.setItem(THEME_KEY, personalTheme);
  } catch {
    // Sin almacenamiento (ventana privada, datos bloqueados): el tema dura la sesion.
  }
}

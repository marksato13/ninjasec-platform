import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/lib/**/*.{ts,tsx}",
  ],
  corePlugins: {
    preflight: false,
  },
  theme: {
    // Nombres de shadcn/ui enlazados a los temas de globals.css: no hay una segunda paleta.
    extend: {
      colors: {
        border: "var(--line)",
        foreground: "var(--text)",
        card: { DEFAULT: "var(--panel)", foreground: "var(--text)" },
        muted: { DEFAULT: "var(--row)", foreground: "var(--muted)" },
        chart: "var(--chart)",
      },
    },
  },
  plugins: [animate],
};

export default config;

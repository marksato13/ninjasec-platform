"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn, Menu, Moon, Pause, Play, Sun } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { applyTheme, readStoredTheme } from "@/components/theme/themes";

import { usePublicNavigation } from "./use-public-navigation";

const mediaRoot = "/brand/portada";
const motionQuery = "(prefers-reduced-motion: reduce)";

function subscribe(listener: () => void) {
  const motion = matchMedia(motionQuery);
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  motion.addEventListener("change", listener);
  return () => {
    observer.disconnect();
    motion.removeEventListener("change", listener);
  };
}

function preferences() {
  const theme =
    document.documentElement.dataset.theme ??
    readStoredTheme() ??
    (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  return (
    (theme === "light" ? "claro" : "oscuro") +
    (matchMedia(motionQuery).matches ? "-static" : "")
  );
}
const serverSnapshot = () => "";

/**
 * Cabecera pública. En la portada el logo baja a `#inicio`; en las demás
 * páginas lleva a `/`. El enlace de la página actual se marca con
 * `aria-current` para que se lea y se vea dónde estás.
 */
export function HomeHeader({ logoHref = "#inicio" }: { logoHref?: string }) {
  const pathname = usePathname();
  const prefs = useSyncExternalStore(subscribe, preferences, serverSnapshot);
  const { available, visiblePaths } = usePublicNavigation();
  const links = visiblePaths ? [...new Set(visiblePaths)].flatMap(path => available.filter(link => link.href === path)) : available;
  const showLogin = links.some(link => link.href === "/login");
  // En /contacto la llamada sobra: la persona ya está en el formulario.
  const showContact = links.some(link => link.href === "/contacto") && pathname !== "/contacto";
  const light = prefs.startsWith("claro");
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);

  return (
    <header className={open ? "cabecera abierta" : "cabecera"}>
      <div className="envoltura">
        <Link
          href={logoHref}
          className="logo"
          aria-label="Ninja Tech, ir al inicio"
        >
          {prefs && (
            <Image
              unoptimized
              src={
                mediaRoot + (light ? "/logo-claro.webp" : "/logo-oscuro.webp")
              }
              width={light ? 296 : 409}
              height={80}
              alt="Ninja Tech"
            />
          )}
        </Link>
        <nav
          className="nav"
          id="home-navigation"
          aria-label="Principal"
          onClick={() => setOpen(false)}
        >
          {links.filter(link => link.href !== "/login").map(link =>
            <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>{link.label}</Link>
          )}
        </nav>
        <div className="acciones">
          <button
            className="control"
            type="button"
            aria-label="Tema oscuro"
            aria-pressed={!light}
            onClick={() => applyTheme(light ? "dark" : "light", true)}
          >
            {light ? <Moon /> : <Sun />}
          </button>
          {showLogin && <Link className="control ingresar" href="/login" aria-current={pathname === "/login" ? "page" : undefined}>
            <LogIn aria-hidden="true" />
            <span>Ingresar</span>
          </Link>}
          {showContact && <Link className="boton boton-principal" href="/contacto">
            Agenda una reunión
          </Link>}
          <button
            ref={menuButton}
            className="control menu-boton"
            type="button"
            aria-controls="home-navigation"
            aria-expanded={open}
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </button>
        </div>
      </div>
    </header>
  );
}

export type SceneName =
  | "portada"
  | "ciberseguridad"
  | "infraestructura"
  | "desarrollo";

function ScenePlayer({
  base,
  visible,
  loop,
  name,
}: {
  base: string;
  visible: boolean;
  loop: boolean;
  name: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [format, setFormat] = useState<"webm" | "mp4" | null>("webm");
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (visible && !paused && !player.ended) {
      void player.play().catch((error: DOMException) => {
        if (error.name === "NotAllowedError") setPaused(true);
      });
    } else player.pause();
  }, [visible, paused, format]);

  if (!format) return null;
  return (
    <>
      <video
        key={format}
        ref={video}
        src={base + "." + format}
        poster={base + ".webp"}
        muted
        playsInline
        loop={loop}
        preload="none"
        aria-hidden="true"
        onLoadedData={() => setReady(true)}
        onEnded={() => setReady(false)}
        onError={() => {
          setReady(false);
          setFormat(format === "webm" ? "mp4" : null);
        }}
      />
      {ready && (
        <button
          aria-pressed={paused}
          className="control pausa"
          type="button"
          aria-label={
            (paused ? "Reanudar" : "Pausar") + " animación de " + name
          }
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play /> : <Pause />}
        </button>
      )}
    </>
  );
}

/**
 * Escena isométrica. `still` deja solo el póster (sin vídeo ni control), para
 * vistas donde la animación distraería de la tarea, como el acceso.
 */
export function HomeScene({ name, still = false }: { name: SceneName; still?: boolean }) {
  const prefs = useSyncExternalStore(subscribe, preferences, serverSnapshot);
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting);
        if (entry.isIntersecting) setEntered(true);
      },
      { threshold: 0.1 },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  // En el servidor `prefs` es "" porque el tema se resuelve en cliente. Pero el
  // tema que el CSS aplica cuando todavia no hay `data-theme` NO es ambiguo:
  // home.css usa `html:not([data-theme="light"]) .home-consulting`, es decir,
  // oscuro por defecto. Asi que el poster oscuro es el correcto, y pintarlo ya
  // en el HTML del servidor quita la espera a la hidratacion.
  //
  // Medido a 390 px con 400 ms de latencia y 50 kB/s: el poster pasaba de
  // 8007 ms (mediana de tres) a aparecer con el primer HTML.
  //
  // Solo la portada. Las otras tres escenas se cargan al entrar en pantalla
  // con IntersectionObserver, que necesita JS de todas formas, y adelantarlas
  // gastaria descarga en algo que quiza no se llegue a ver.
  const tema = prefs ? prefs.split("-")[0] : "oscuro";
  const base = mediaRoot + "/" + name + "-" + tema;
  const esPortada = name === "portada";
  return (
    <figure className="escena" data-escena={name} ref={ref}>
      {(prefs || esPortada) && (entered || esPortada) && (
        <Image
          unoptimized
          src={base + ".webp"}
          alt=""
          width={640}
          height={480}
          loading={esPortada ? "eager" : "lazy"}
          fetchPriority={esPortada ? "high" : undefined}
        />
      )}
      {prefs && !still && !prefs.endsWith("-static") && entered && (
        <ScenePlayer
          key={base}
          base={base}
          visible={visible}
          loop={name === "portada"}
          name={name}
        />
      )}
    </figure>
  );
}

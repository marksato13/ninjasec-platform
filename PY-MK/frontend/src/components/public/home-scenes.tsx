"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn, Menu, Moon, Pause, Play, Sun } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { THEME_KEY, applyTheme, readStoredTheme } from "@/components/theme/themes";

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
 * Resuelve el tema y pone el `src` del poster de la portada ANTES de pintar,
 * sin esperar a React.
 *
 * Por que hace falta: `prefs` sale de useSyncExternalStore con instantanea de
 * servidor vacia, asi que el poster no existia hasta la hidratacion. Medido a
 * 390 px con 400 ms de latencia y 50 kB/s, tardaba 8007 ms.
 *
 * Por que NO se pinta el `src` desde el servidor: el servidor no sabe el tema,
 * y poner el oscuro por defecto rompe la garantia de 11-P-08, que exige que en
 * tema claro no se pida ningun activo oscuro antes de cambiar de tema
 * (portada.spec.ts:72). Ademas provocaba destello y doble descarga.
 *
 * Este guion corre durante el analisis del HTML, sin red, y pide SOLO el
 * activo del tema correcto. Replica exactamente `preferences()` de arriba:
 * `data-theme`, luego lo guardado, luego `prefers-color-scheme`.
 */
const GUION_POSTER = `(function(){try{
var d=document.documentElement,t=d.dataset.theme||localStorage.getItem(${JSON.stringify(THEME_KEY)})||(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");
var i=document.currentScript.previousElementSibling;
if(i&&i.tagName==="IMG"&&!i.getAttribute("src"))i.setAttribute("src","${mediaRoot}/portada-"+(t==="light"?"claro":"oscuro")+".webp");
}catch(e){}})();`;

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
  const esPortada = name === "portada";
  const base = mediaRoot + "/" + name + "-" + (prefs || "oscuro").split("-")[0];
  return (
    <figure className="escena" data-escena={name} ref={ref}>
      {esPortada ? (
        // La portada se pinta siempre, tambien en el servidor, pero SIN `src`:
        // el servidor no sabe el tema. El hueco queda reservado por el ancho y
        // el alto, y el guion de abajo pone el `src` del tema correcto durante
        // el analisis del HTML, antes de pintar y sin esperar a React.
        //
        // `suppressHydrationWarning` porque el `src` que React calcula al
        // hidratar es el mismo que ya puso el guion, pero React no lo sabe.
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={prefs ? base + ".webp" : undefined}
            alt=""
            width={640}
            height={480}
            fetchPriority="high"
            decoding="async"
            suppressHydrationWarning
          />
          <script dangerouslySetInnerHTML={{ __html: GUION_POSTER }} />
        </>
      ) : (
        prefs &&
        entered && (
          <Image
            unoptimized
            src={base + ".webp"}
            alt=""
            width={640}
            height={480}
            loading="lazy"
          />
        )
      )}
      {prefs && !still && !prefs.endsWith("-static") && entered && (
        <ScenePlayer
          key={base}
          base={base}
          visible={visible}
          loop={esPortada}
          name={name}
        />
      )}
    </figure>
  );
}

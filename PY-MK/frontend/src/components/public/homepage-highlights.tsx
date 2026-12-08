"use client";

import Image from "next/image";
import { useEffect, useRef, useSyncExternalStore, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getHighlights, type Highlight, type Theme } from "@/lib/api/homepage";
import { QK } from "@/lib/query-keys";

const fallback = "/brand/poses/tech-escudo-ventana.webp";
function subscribe(listener: () => void) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  motion.addEventListener("change", listener);
  return () => {
    observer.disconnect();
    motion.removeEventListener("change", listener);
  };
}
function preferences() {
  const light = document.documentElement.dataset.theme === "light";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return `${light ? "light" : "dark"}-${reduced ? "static" : "motion"}`;
}
function AreaVideo({ src, poster, title, onError }: {
  src: string; poster: string; title: string; onError: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === "undefined") return;
    let shouldPlay = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if (shouldPlay && !video.ended) void video.play().catch(() => {});
        shouldPlay = false;
      } else if (!video.paused) {
        shouldPlay = !video.ended;
        video.pause();
      }
    }, { threshold: 0.25 });
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, []);
  return <video ref={ref} src={src} poster={poster} preload="none" muted playsInline controls
    style={{ width: "100%", height: 180, objectFit: "contain" }}
    aria-label={`Animación de ${title}`} onError={onError} />;
}
function HighlightMedia({ item, theme, reduced }: { item: Highlight; theme: Theme; reduced: boolean }) {
  const [failed, setFailed] = useState<string[]>([]);
  const other = theme === "light" ? "dark" : "light";
  const poster = [item.media[`${theme}-image`], item.media[`${other}-image`], fallback]
    .find((url) => url && !failed.includes(url));
  const video = item.media[`${theme}-video`];
  const style = { width: "100%", height: 180, objectFit: "contain" as const };
  if (!reduced && video && poster && !failed.includes(video)) {
    return <AreaVideo key={video} src={video} poster={poster} title={item.title}
      onError={() => setFailed(prev => [...prev, video])} />;
  }
  return poster ? <Image src={poster} unoptimized alt="" width={320} height={180} style={style}
    onError={() => setFailed(prev => [...prev, poster])} /> : null;
}
export function HomepageHighlights() {
  const { data, isError } = useQuery({ queryKey: QK.highlights(), queryFn: getHighlights });
  const prefs = useSyncExternalStore(subscribe, preferences, () => "dark-static");
  if (isError || !data?.length) return null;
  return <section className="page-stack" aria-labelledby="featured-services">
    <h2 id="featured-services">Servicios destacados</h2>
    <div className="marketing-grid marketing-grid--three">
      {data.map(item => <article className="panel" key={item.slug}>
        <HighlightMedia key={prefs} item={item} theme={prefs.startsWith("light") ? "light" : "dark"} reduced={prefs.endsWith("static")} />
        <h3>{item.title}</h3>
        {item.summary && <p>{item.summary}</p>}
      </article>)}
    </div>
  </section>;
}

"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const BREAKPOINT = "(max-width: 920px)";
const PREFERENCE = "ninjatech_sidebar_compact";

function subscribe(listener: () => void) {
  const media = window.matchMedia(BREAKPOINT);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export function useSidebar() {
  const mobile = useSyncExternalStore(subscribe, () => window.matchMedia(BREAKPOINT).matches, () => false);
  const [drawer, setDrawer] = useState(false);
  const [compact, setCompact] = useState(() => {
    try { return window.localStorage.getItem(PREFERENCE) === "1"; }
    catch { return false; }
  });
  const open = mobile && drawer;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    document.querySelector<HTMLElement>(".sidebar-close")?.focus();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("keydown", onEscape);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open]);

  function toggle() {
    if (mobile) return setDrawer(!drawer);
    setCompact(!compact);
    try { window.localStorage.setItem(PREFERENCE, compact ? "0" : "1"); }
    catch { /* Sin almacenamiento, la preferencia dura esta visita. */ }
  }

  return { open, collapsed: !mobile && compact, expanded: mobile ? open : !compact, toggle, close: () => setDrawer(false) };
}

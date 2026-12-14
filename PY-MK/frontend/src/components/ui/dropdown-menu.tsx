"use client";

import { Ellipsis } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

type DropdownProps = {
  label: string;
  trigger?: ReactNode;
  children: ReactNode;
};

export function DropdownMenu({ label, trigger, children }: DropdownProps) {
  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (!popover.current?.contains(event.target as Node)) popover.current?.hidePopover();
    };
    const resize = () => popover.current?.hidePopover();
    document.addEventListener("scroll", close, true);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", resize);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={trigger ? "user-menu-trigger" : "button button-icon button-ghost"}
        ref={button}
        popoverTarget={id}
        aria-label={label}
        aria-expanded={open}
      >
        {trigger ?? <Ellipsis size={18} aria-hidden="true" />}
      </button>
      <div
        id={id}
        ref={popover}
        popover="auto"
        className="dropdown-menu"
        onToggle={(event) => {
          const visible = event.newState === "open";
          setOpen(visible);
          const menu = event.currentTarget;
          const anchor = button.current;
          if (!visible || !anchor) return;
          const rect = anchor.getBoundingClientRect();
          const top = rect.bottom + 8;
          const before = rect.top - menu.offsetHeight - 8;
          menu.style.top = Math.max(8, top + menu.offsetHeight > window.innerHeight - 8 ? before : top) + "px";
          menu.style.left = Math.max(8, rect.right - menu.offsetWidth) + "px";
          menu.querySelector<HTMLElement>("a[href],button:enabled")?.focus({ preventScroll: true });
        }}
        onClick={(event) => {
          if ((event.target as Element).closest("a[href],button:enabled")) event.currentTarget.hidePopover();
        }}
        onKeyDown={(event) => {
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("a[href],button:enabled"));
          const index = items.indexOf(document.activeElement as HTMLElement);
          if (event.key === "Escape") {
            event.stopPropagation();
            event.currentTarget.hidePopover();
            button.current?.focus();
          }
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
          }
        }}
        onBlur={(event) => {
          if (event.relatedTarget && event.relatedTarget !== button.current && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.hidePopover();
        }}
      >
        {children}
      </div>
    </>
  );
}

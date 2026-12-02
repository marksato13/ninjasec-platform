"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

type ModalProps = {
  isOpen: boolean;
  title?: ReactNode;
  focusTitle?: boolean;
  // Dónde devolver el foco al cerrar si el origen ya no lo admite. Debe ser estable
  // (useCallback): una función nueva en cada render repetiría el efecto de foco.
  getReturnFocus?: () => HTMLElement | null;
  backdropClassName?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex^="-"])';

export function Modal({ isOpen, ...props }: ModalProps) {
  return isOpen ? <ModalAbierto {...props} /> : null;
}

/*
 * No usa <dialog>: su capa superior taparía las confirmaciones de SweetAlert2 que
 * se abren sobre un modal. El teclado se atiende dentro del modal y no en el
 * documento, para que Escape en una confirmación no cierre también lo de debajo.
 */
function ModalAbierto({ title, focusTitle, getReturnFocus, backdropClassName, onClose, children, footer }: Omit<ModalProps, "isOpen">) {
  const tituloId = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const dialogo = useRef<HTMLDivElement>(null);
  const pulsadoEnFondo = useRef(false);
  // Se guarda al montar, antes de que un campo con autoFocus se lleve el foco.
  const [origen] = useState(() => (typeof document === "undefined" ? null : document.activeElement));

  useEffect(() => {
    const nodo = dialogo.current;
    if (nodo && !nodo.contains(document.activeElement)) {
      ((focusTitle && titulo.current) || nodo).focus({ preventScroll: true });
    }
    return () => {
      const activo = document.activeElement;
      const focoPerdido = !activo || activo === document.body || nodo?.contains(activo);
      const preferido = getReturnFocus?.();
      const destino = preferido?.isConnected ? preferido : origen;
      if (focoPerdido && destino instanceof HTMLElement && destino.isConnected) destino.focus({ preventScroll: true });
    };
  }, [focusTitle, origen, getReturnFocus]);

  // Al guardar, el botón se deshabilita y el foco cae en el body: ahí no llega el
  // onKeyDown del modal. Con una confirmación abierta el foco está en ella, no en el body.
  useEffect(() => {
    function alPerderFoco(event: globalThis.KeyboardEvent) {
      if (event.target !== document.body || event.defaultPrevented) return;
      const abiertos = document.querySelectorAll(".modal");
      if (abiertos[abiertos.length - 1] !== dialogo.current) return;
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        event.preventDefault();
        dialogo.current?.focus();
      }
    }
    document.addEventListener("keydown", alPerderFoco);
    return () => document.removeEventListener("keydown", alPerderFoco);
  }, [onClose]);

  function alPulsarTecla(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
    event.stopPropagation();
    onClose();
  }

  function enfocarUltimo() {
    const visibles = Array.from(dialogo.current?.querySelectorAll<HTMLElement>(ENFOCABLES) ?? []).filter(
      (el) => el.getClientRects().length > 0,
    );
    (visibles.at(-1) ?? dialogo.current)?.focus();
  }

  return (
    <div
      className={backdropClassName ? `modal-backdrop ${backdropClassName}` : "modal-backdrop"}
      role="presentation"
      onKeyDown={alPulsarTecla}
      // Arrastrar desde un campo hasta el fondo, al seleccionar texto, no cierra.
      onPointerDown={(event) => { pulsadoEnFondo.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && pulsadoEnFondo.current) onClose();
      }}
    >
      <div className="modal-borde" tabIndex={0} onFocus={enfocarUltimo} />
      <div
        ref={dialogo}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? tituloId : undefined}
        aria-label={title ? undefined : "Diálogo"}
        tabIndex={-1}
      >
        <div className="modal-header">
          <div>
            {title ? <h3 id={tituloId} ref={titulo} tabIndex={focusTitle ? -1 : undefined}>{title}</h3> : null}
          </div>
          <button className="button button-ghost button-icon" type="button" onClick={onClose} aria-label="Cerrar">
            <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
              <path fill="currentColor" d="M18.3 5.7a1 1 0 0 0-1.4 0L12 10.6 7.1 5.7a1 1 0 0 0-1.4 1.4L10.6 12l-4.9 4.9a1 1 0 1 0 1.4 1.4l4.9-4.9 4.9 4.9a1 1 0 0 0 1.4-1.4L13.4 12l4.9-4.9a1 1 0 0 0 0-1.4z" />
            </svg>
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
      </div>
      <div className="modal-borde" tabIndex={0} onFocus={() => dialogo.current?.focus()} />
    </div>
  );
}

import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type DialogVariant = 'modal' | 'drawer' | 'sheet' | 'flyout';

interface DialogProps {
  // Nombre accesible del dialogo (aria-label).
  label: string;
  onClose: () => void;
  variant?: DialogVariant;
  // Ancho en px para modal/drawer (en celular siempre se vuelven hoja inferior).
  width?: number;
  // Pantalla completa en celular (ej. Nuevo turno), en vez de hoja inferior.
  fullOnMobile?: boolean;
  className?: string;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Solo los enfocables que se ven: un boton oculto por CSS (display:none) no
// puede recibir foco y rompia el foco inicial y la trampa de Tab.
function visibleFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

// Cantidad de dialogos abiertos: el scroll del fondo se bloquea mientras haya
// alguno y se libera recien cuando se cierra el ultimo.
let openCount = 0;

// Base de drawers, modales, hojas y paneles flotantes: role="dialog" con nombre
// accesible, cierra con Esc y con clic en el scrim, atrapa el foco con Tab y lo
// devuelve al elemento que lo abrio. El resto de los estilos vive en layout.css.
export function Dialog({
  label,
  onClose,
  variant = 'modal',
  width,
  fullOnMobile,
  className = '',
  children,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const preferred = panel.querySelector<HTMLElement>('[data-autofocus]');
      (preferred ?? visibleFocusables(panel)[0] ?? panel).focus({ preventScroll: true });
    }
    openCount += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      openCount -= 1;
      if (openCount === 0) document.body.style.overflow = '';
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      onCloseRef.current();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const items = visibleFocusables(panelRef.current);
    if (items.length === 0) {
      event.preventDefault();
      panelRef.current.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const style = width ? ({ '--dialog-width': `${width}px` } as CSSProperties) : undefined;

  return createPortal(
    <div
      className={`dialog-overlay dialog-overlay--${variant}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`dialog dialog--${variant}${fullOnMobile ? ' dialog--full-mobile' : ''} ${className}`.trim()}
        style={style}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

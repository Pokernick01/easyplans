import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

interface Anchor {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

const MARGIN = 6;
const ITEMS = '[role^="menuitem"]:not(:disabled)';

/** A panel over everything else, kept inside the window. Closes on Escape or a press outside. */
export function FloatingPanel({ anchor, align = 'start', role = 'menu', label, onClose, className = '', children }: {
  anchor: Anchor;
  align?: 'start' | 'end';
  role?: 'menu' | 'dialog';
  label: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const { x, y, width = 0, height = 0 } = anchor;

  useLayoutEffect(() => {
    const size = panel.current!.getBoundingClientRect();
    const left = align === 'end' ? x + width - size.width : x;
    const below = y + height + (height ? 4 : 0);
    const above = y - size.height - (height ? 4 : 0);
    const top = below + size.height > window.innerHeight - MARGIN && above > MARGIN ? above : below;
    setPlace({
      left: Math.max(MARGIN, Math.min(left, window.innerWidth - size.width - MARGIN)),
      top: Math.max(MARGIN, Math.min(top, window.innerHeight - size.height - MARGIN)),
    });
  }, [x, y, width, height, align]);

  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  // The panel is hidden until it has a place, and a hidden element cannot take the focus.
  const placed = place !== null;
  useEffect(() => {
    if (!placed) return;
    const before = document.activeElement as HTMLElement | null;
    const element = panel.current!;
    (element.querySelector<HTMLElement>(role === 'menu' ? ITEMS : 'input, select, button') ?? element).focus({ preventScroll: true });
    const onPress = (event: PointerEvent) => {
      if (!element.contains(event.target as Node)) close.current();
    };
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || element.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
    };
    const onMove = () => close.current();
    document.addEventListener('pointerdown', onPress, true);
    document.addEventListener('keydown', onEscape, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      document.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('resize', onMove);
      if (element.contains(document.activeElement) || document.activeElement === document.body) before?.focus({ preventScroll: true });
    };
  }, [role, placed]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (role !== 'menu') return;
    if (event.key === 'Tab') {
      event.preventDefault();
      onClose();
      return;
    }
    const items = [...panel.current!.querySelectorAll<HTMLElement>(ITEMS)];
    const current = items.indexOf(document.activeElement as HTMLElement);
    const target = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: items.length - 1 }[event.key];
    if (target === undefined || !items.length) return;
    event.preventDefault();
    items[(target + items.length) % items.length].focus();
  }

  return createPortal(
    <div
      ref={panel}
      role={role}
      aria-label={label}
      tabIndex={-1}
      className={`ep-dropdown ep-floating ${className}`}
      style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? 'visible' : 'hidden' }}
      onKeyDown={onKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {children}
    </div>,
    document.body,
  );
}

/** A button that opens a floating panel below itself. */
export function Dropdown({ button, label, role, align, className = 'ep-menu-btn', panelClass, tip, chevron, children }: {
  button: ReactNode;
  label: string;
  role?: 'menu' | 'dialog';
  align?: 'start' | 'end';
  className?: string;
  panelClass?: string;
  tip?: 'top' | 'bottom';
  chevron?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const close = () => setAnchor(null);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`${className} ${anchor ? 'is-open' : ''}`}
        aria-haspopup={role ?? 'menu'}
        aria-expanded={anchor !== null}
        aria-label={label}
        data-tip={tip && !anchor ? label : undefined}
        data-tip-side={tip}
        // The outside press closes an open panel first; this keeps the click from reopening it.
        onPointerDown={(event) => { if (anchor) event.currentTarget.dataset.closing = 'true'; }}
        onClick={(event) => {
          const button = event.currentTarget;
          if (button.dataset.closing) {
            delete button.dataset.closing;
            return;
          }
          const { left, top, width, height } = button.getBoundingClientRect();
          setAnchor({ x: left, y: top, width, height });
        }}
      >
        {button}
        {chevron && <Icon name="chevronDown" size={12} />}
      </button>
      {anchor && (
        <FloatingPanel anchor={anchor} align={align} role={role} label={label} className={panelClass} onClose={close}>
          {children(close)}
        </FloatingPanel>
      )}
    </>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Tip { text: string; side: string; rect: DOMRect }

const DELAY = 350;
const GAP = 8;

/** One tooltip for every element with `data-tip`, drawn above any clipping container. */
export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target: HTMLElement | null = null;
    let lastShown = 0;

    const hide = () => {
      clearTimeout(timer);
      if (target) lastShown = performance.now();
      target = null;
      setTip(null);
    };
    const show = (event: Event) => {
      const element = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tip]') : null;
      if (element === target) return;
      const wasOpen = target !== null || performance.now() - lastShown < 200;
      hide();
      if (!element) return;
      // Clicking also focuses; only keyboard focus should explain a button.
      if (event.type === 'focusin' && !element.matches(':focus-visible')) return;
      target = element;
      timer = setTimeout(() => {
        if (!element.isConnected || !element.dataset.tip) return;
        setTip({ text: element.dataset.tip, side: element.dataset.tipSide ?? 'bottom', rect: element.getBoundingClientRect() });
      }, wasOpen ? 0 : DELAY);
    };
    const onPointer = (event: PointerEvent) => { if (event.pointerType === 'mouse') show(event); };

    document.addEventListener('pointerover', onPointer);
    document.addEventListener('focusin', show);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', onPointer);
      document.removeEventListener('focusin', show);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const element = bubble.current;
    if (!tip || !element) return;
    const { width, height } = element.getBoundingClientRect();
    const { rect, side } = tip;
    const x = side === 'right' ? rect.right + GAP : side === 'left' ? rect.left - GAP - width : rect.left + (rect.width - width) / 2;
    const y = side === 'top' ? rect.top - GAP - height : side === 'bottom' ? rect.bottom + GAP : rect.top + (rect.height - height) / 2;
    element.style.left = `${Math.max(4, Math.min(x, window.innerWidth - width - 4))}px`;
    element.style.top = `${Math.max(4, Math.min(y, window.innerHeight - height - 4))}px`;
  }, [tip]);

  if (!tip) return null;
  const [label, keys] = tip.text.split('  ');
  return <div ref={bubble} className="ep-tip" aria-hidden="true">{label}{keys && <kbd>{keys}</kbd>}</div>;
}

import type { Point } from '@/types/geometry';
import type { Camera } from '@/renderer/camera';
import { toolManager } from '@/tools/tool-manager';
import { useUIStore } from '@/store/ui-store';

const CLICK_SLOP = 4;
const TOUCH_SLOP = 8;
const DOUBLE_TAP_MS = 320;

export interface CanvasInput {
  /** The mouse is over the canvas or dragging from it. */
  isInside(): boolean;
  updateCursor(): void;
  detach(): void;
}

const inPlan = () => useUIStore.getState().viewMode !== 'isometric';

/** Connect mouse, wheel, touch and the space bar to the camera and the active tool. */
export function attachCanvasInput(canvas: HTMLCanvasElement, camera: Camera, repaint: () => void): CanvasInput {
  let inside = false;
  let spaceHeld = false;
  /** What the pressed mouse button is doing. */
  let drag: { kind: 'pan' | 'orbit' | 'tool'; button: number; from: Point; last: Point; moved: boolean } | null = null;

  const local = (event: { clientX: number; clientY: number }): Point => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const at = (event: { clientX: number; clientY: number }) => {
    const screen = local(event);
    return { screen, world: camera.screenToWorld(screen) };
  };

  function updateCursor(): void {
    if (drag?.kind === 'pan' && drag.moved) canvas.style.cursor = 'grabbing';
    else if (drag?.kind === 'orbit') canvas.style.cursor = 'grabbing';
    else if (spaceHeld || !inPlan()) canvas.style.cursor = 'grab';
    else canvas.style.cursor = toolManager.getCursor();
  }

  function openMenu(event: { clientX: number; clientY: number }): void {
    const { world } = at(event);
    toolManager.onContextMenu(world);
    useUIStore.getState().setContextMenu({ x: event.clientX, y: event.clientY, world });
  }

  // -------------------------------------------------------------------------
  // Mouse
  // -------------------------------------------------------------------------

  function onMouseDown(event: MouseEvent): void {
    canvas.focus({ preventScroll: true });
    if (drag) return;
    const pan = event.button === 1 || event.button === 2 || (event.button === 0 && spaceHeld);
    if (!pan && event.button !== 0) return;
    // Control-click on a Mac opens the context menu instead.
    if (event.button === 0 && event.ctrlKey && /Mac/.test(navigator.platform)) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });

    const from = { x: event.clientX, y: event.clientY };
    drag = { kind: pan ? 'pan' : inPlan() ? 'tool' : 'orbit', button: event.button, from, last: from, moved: false };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    if (drag.kind === 'tool') {
      const { world, screen } = at(event);
      useUIStore.getState().setCursorPos(world);
      toolManager.onMouseDown(world, screen, event);
    }
    updateCursor();
    repaint();
  }

  function onMouseMove(event: MouseEvent): void {
    const ui = useUIStore.getState();
    const { world, screen } = at(event);
    if (drag) {
      const dx = event.clientX - drag.last.x;
      const dy = event.clientY - drag.last.y;
      drag.last = { x: event.clientX, y: event.clientY };
      drag.moved ||= Math.hypot(event.clientX - drag.from.x, event.clientY - drag.from.y) >= CLICK_SLOP;
      if (drag.kind === 'pan') ui.panBy(dx, dy);
      if (drag.kind === 'orbit') {
        ui.setIsoRotation(ui.isoRotation + dx * 0.5);
        ui.setIsoElevation(ui.isoElevation + dy * 0.3);
      }
    }
    if (inPlan() && drag?.kind !== 'pan') {
      ui.setCursorPos(world);
      toolManager.onMouseMove(world, screen, event);
    }
    updateCursor();
    repaint();
  }

  function endDrag(): void {
    drag = null;
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
  }

  function onMouseUp(event: MouseEvent): void {
    if (!drag || event.button !== drag.button) return;
    const { kind, moved } = drag;
    endDrag();
    if (kind === 'tool') {
      const { world, screen } = at(event);
      toolManager.onMouseUp(world, screen, event);
    } else if (event.button === 2 && !moved && inPlan() && !toolManager.finish()) {
      openMenu(event);
    }
    updateCursor();
    repaint();
  }

  /** Moves outside a drag come from the canvas; during one, the window listens. */
  function onHover(event: MouseEvent): void {
    inside = true;
    if (!drag) onMouseMove(event);
  }

  function onLeave(): void {
    if (drag) return;
    inside = false;
    toolManager.onLeave();
    repaint();
  }

  function onDoubleClick(event: MouseEvent): void {
    if (!inPlan() || event.button !== 0 || spaceHeld) return;
    const { world, screen } = at(event);
    toolManager.onDoubleClick(world, screen, event);
    repaint();
  }

  function onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    // A right click was already handled on release. This is the Menu key or a control-click.
    if (event.button !== 2 && inPlan()) openMenu(event);
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    const ui = useUIStore.getState();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    if (!inPlan()) {
      if (event.shiftKey) ui.setIsoRotation(ui.isoRotation + (dy > 0 ? 4 : -4));
      else ui.setIsoElevation(ui.isoElevation + (dy > 0 ? 1.5 : -1.5));
    } else if (event.ctrlKey || event.metaKey) {
      // Trackpad pinches arrive as many small steps, mouse wheels as few large ones.
      const speed = Math.abs(dy) < 50 ? 0.01 : 0.0018;
      ui.zoomBy(Math.exp(-Math.max(-150, Math.min(150, dy)) * speed), local(event));
    } else {
      // Some browsers already turn a shifted wheel sideways.
      const sideways = event.shiftKey && !dx;
      ui.panBy(sideways ? -dy : -dx, sideways ? 0 : -dy);
    }
  }

  // -------------------------------------------------------------------------
  // Touch
  // -------------------------------------------------------------------------

  let touch: { kind: 'tap' | 'pan' | 'aim' | 'draw' | 'pinch'; from: Point; last: Point; spread: number } | null = null;
  let lastTap: { time: number; point: Point } | null = null;
  const asMouse = (event: TouchEvent) => event as unknown as MouseEvent;

  function pinchOf(touches: TouchList): { point: Point; spread: number } {
    const [a, b] = [touches[0], touches[1]];
    return {
      point: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
      spread: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
    };
  }

  function onTouchStart(event: TouchEvent): void {
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    if (event.touches.length > 1) {
      // A second finger means navigation, so drop what the first one began.
      if (touch?.kind === 'draw') toolManager.cancel();
      const { point, spread } = pinchOf(event.touches);
      touch = { kind: 'pinch', from: point, last: point, spread };
      repaint();
      return;
    }
    const finger = event.touches[0];
    const point = { x: finger.clientX, y: finger.clientY };
    const { world, screen } = at(finger);
    const grip = inPlan() ? toolManager.touchAction(world) : 'pan';
    touch = { kind: grip, from: point, last: point, spread: 0 };
    if (!inPlan()) return;
    useUIStore.getState().setCursorPos(world);
    if (grip === 'draw') toolManager.onMouseDown(world, screen, asMouse(event));
    else if (grip === 'aim') toolManager.onMouseMove(world, screen, asMouse(event));
    repaint();
  }

  function onTouchMove(event: TouchEvent): void {
    event.preventDefault();
    if (!touch) return;
    const ui = useUIStore.getState();
    if (touch.kind === 'pinch') {
      if (event.touches.length < 2) return;
      const { point, spread } = pinchOf(event.touches);
      const dx = point.x - touch.last.x;
      const dy = point.y - touch.last.y;
      if (inPlan()) {
        ui.panBy(dx, dy);
        if (touch.spread > 0) ui.zoomBy(spread / touch.spread, local({ clientX: point.x, clientY: point.y }));
      } else {
        ui.setIsoRotation(ui.isoRotation + dx * 0.25);
        ui.setIsoElevation(ui.isoElevation - (spread - touch.spread) * 0.08);
      }
      touch.last = point;
      touch.spread = spread;
      return;
    }
    const finger = event.touches[0];
    const point = { x: finger.clientX, y: finger.clientY };
    if (touch.kind === 'tap') {
      if (Math.hypot(point.x - touch.from.x, point.y - touch.from.y) <= TOUCH_SLOP) return;
      touch.kind = 'pan';
      touch.last = point;
    }
    if (touch.kind === 'pan') {
      const dx = point.x - touch.last.x;
      const dy = point.y - touch.last.y;
      if (inPlan()) ui.panBy(dx, dy);
      else {
        ui.setIsoRotation(ui.isoRotation + dx * 0.35);
        ui.setIsoElevation(ui.isoElevation + dy * 0.2);
      }
    } else {
      const { world, screen } = at(finger);
      ui.setCursorPos(world);
      toolManager.onMouseMove(world, screen, asMouse(event));
    }
    touch.last = point;
    repaint();
  }

  function onTouchEnd(event: TouchEvent): void {
    event.preventDefault();
    const ended = touch;
    // After a pinch, wait until every finger is up before drawing again.
    if (event.touches.length) return;
    touch = null;
    if (!ended || !inPlan()) return;
    const finger = event.changedTouches[0];
    const { world, screen } = at(finger);
    if (event.type === 'touchcancel') {
      if (ended.kind === 'draw') toolManager.cancel();
    } else if (ended.kind === 'tap' || ended.kind === 'aim') {
      toolManager.onMouseDown(world, screen, asMouse(event));
      toolManager.onMouseUp(world, screen, asMouse(event));
      const now = performance.now();
      const point = { x: finger.clientX, y: finger.clientY };
      if (lastTap && now - lastTap.time < DOUBLE_TAP_MS && Math.hypot(point.x - lastTap.point.x, point.y - lastTap.point.y) < 24) {
        toolManager.onDoubleClick(world, screen, asMouse(event));
        lastTap = null;
      } else {
        lastTap = { time: now, point };
      }
    } else if (ended.kind === 'draw') {
      toolManager.onMouseUp(world, screen, asMouse(event));
    }
    repaint();
  }

  // -------------------------------------------------------------------------
  // Space bar
  // -------------------------------------------------------------------------

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
    // Buttons and fields keep their own use of the space bar unless the mouse is over the plan.
    const target = event.target as HTMLElement;
    if (target !== canvas && target !== document.body && (!inside || target.matches('input, textarea, select, [contenteditable]'))) return;
    event.preventDefault();
    if (spaceHeld) return;
    spaceHeld = true;
    updateCursor();
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.key !== ' ' || !spaceHeld) return;
    event.preventDefault();
    spaceHeld = false;
    updateCursor();
  }

  function onBlur(): void {
    spaceHeld = false;
    if (drag) {
      if (drag.kind === 'tool') toolManager.cancel();
      endDrag();
    }
    updateCursor();
    repaint();
  }

  const controller = new AbortController();
  const { signal } = controller;
  const active = { signal, passive: false };
  // Shortcuts typed after a click would light up the focus frame, which is only for keyboard users.
  canvas.addEventListener('pointerdown', () => { canvas.dataset.pointer = ''; }, { signal });
  canvas.addEventListener('blur', () => { delete canvas.dataset.pointer; }, { signal });
  canvas.addEventListener('mousedown', onMouseDown, { signal });
  canvas.addEventListener('mousemove', onHover, { signal });
  canvas.addEventListener('mouseleave', onLeave, { signal });
  canvas.addEventListener('dblclick', onDoubleClick, { signal });
  canvas.addEventListener('contextmenu', onContextMenu, { signal });
  canvas.addEventListener('wheel', onWheel, active);
  canvas.addEventListener('touchstart', onTouchStart, active);
  canvas.addEventListener('touchmove', onTouchMove, active);
  canvas.addEventListener('touchend', onTouchEnd, active);
  canvas.addEventListener('touchcancel', onTouchEnd, active);
  window.addEventListener('keydown', onKeyDown, { signal });
  window.addEventListener('keyup', onKeyUp, { signal });
  window.addEventListener('blur', onBlur, { signal });

  return {
    isInside: () => inside,
    updateCursor,
    detach: () => {
      endDrag();
      controller.abort();
    },
  };
}

import { useRef } from 'react';
import type { PointerEvent } from 'react';
import { useUIStore } from '@/store/ui-store';
import { BASE_PIXELS_PER_METER } from '@/tools/tool-context';

/** World distance the bars cover, in meters, centered on the origin. */
const EXTENT = 100;
const MIN_THUMB = 0.08;

export function Scrollbars() {
  const visible = useUIStore((s) => s.zoom > 1.05 && s.viewport.width > 0);
  return visible ? <><Scrollbar axis="x" /><Scrollbar axis="y" /></> : null;
}

function Scrollbar({ axis }: { axis: 'x' | 'y' }) {
  const total = useUIStore((s) => EXTENT * BASE_PIXELS_PER_METER * s.zoom);
  const pan = useUIStore((s) => s.panOffset[axis]);
  const view = useUIStore((s) => (axis === 'x' ? s.viewport.width : s.viewport.height));
  const grabbed = useRef<{ at: number; pan: number } | null>(null);

  const size = Math.max(MIN_THUMB, Math.min(1, view / total));
  const start = Math.max(0, Math.min(1 - size, 0.5 - pan / total - size / 2));
  const position = (event: PointerEvent) => (axis === 'x' ? event.clientX : event.clientY);
  const setPan = (value: number) => {
    const ui = useUIStore.getState();
    ui.setPan({ ...ui.panOffset, [axis]: value });
  };

  return (
    <div
      className={`ep-scrollbar is-${axis}`}
      aria-hidden="true"
      onPointerDown={(event) => {
        event.preventDefault();
        const track = event.currentTarget;
        track.setPointerCapture(event.pointerId);
        let from = pan;
        if (event.target === track) {
          // Pressing the track jumps there first, then keeps dragging.
          const rect = track.getBoundingClientRect();
          const ratio = axis === 'x' ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
          from = (0.5 - ratio) * total;
          setPan(from);
        }
        grabbed.current = { at: position(event), pan: from };
      }}
      onPointerMove={(event) => {
        if (grabbed.current) setPan(grabbed.current.pan - ((position(event) - grabbed.current.at) / view) * total);
      }}
      onPointerUp={() => { grabbed.current = null; }}
      onPointerCancel={() => { grabbed.current = null; }}
    >
      <div
        className="ep-scrollbar-thumb"
        style={axis === 'x' ? { left: `${start * 100}%`, width: `${size * 100}%` } : { top: `${start * 100}%`, height: `${size * 100}%` }}
      />
    </div>
  );
}

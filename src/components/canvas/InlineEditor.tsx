import { useEffect, useRef, useState } from 'react';
import type { Room, TextLabel } from '@/types/elements';
import type { Point } from '@/types/geometry';
import { interiorPoint } from '@/engine/geometry/room-sync';
import { amendChange } from '@/store/history';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { BASE_PIXELS_PER_METER } from '@/tools/tool-context';
import { useTranslation } from '@/utils/i18n';

/** Types a text label or a room name right where it sits on the plan. */
export function InlineEditor() {
  const editingId = useUIStore((s) => s.editingId);
  const element = useProjectStore(({ project }) =>
    editingId ? project.floors[project.activeFloorIndex]?.elements[editingId] : undefined);
  if (element?.type !== 'text' && element?.type !== 'room') return null;
  return <Editor key={element.id} element={element} />;
}

function Editor({ element }: { element: TextLabel | Room }) {
  const t = useTranslation();
  const zoom = useUIStore((s) => s.zoom);
  const pan = useUIStore((s) => s.panOffset);
  const viewport = useUIStore((s) => s.viewport);
  const isText = element.type === 'text';
  const [value, setValue] = useState(isText ? element.text : element.label);
  const field = useRef<HTMLTextAreaElement>(null);
  const closed = useRef(false);

  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);

  function close(save: boolean) {
    if (closed.current) return;
    closed.current = true;
    const ui = useUIStore.getState();
    const isNew = ui.editingNew;
    ui.setEditing(null);
    const { project, updateElement, removeElement } = useProjectStore.getState();
    const floor = project.activeFloorIndex;
    if (!save || !project.floors[floor]?.elements[element.id]) return;
    const text = value.trim();
    const change = () => {
      if (isText && !text) {
        ui.clearSelection();
        removeElement(floor, element.id);
      } else if (isText) {
        if (text !== element.text) updateElement(floor, element.id, { text });
      } else if (text !== element.label) {
        updateElement(floor, element.id, { label: text });
      }
    };
    // Naming something just placed belongs to the same undo step as placing it.
    if (isNew) amendChange(change);
    else change();
  }

  const ppm = zoom * BASE_PIXELS_PER_METER;
  const toScreen = (point: Point) => ({
    left: point.x * ppm + viewport.width / 2 + pan.x,
    top: point.y * ppm + viewport.height / 2 + pan.y,
  });
  const lines = value.split('\n');
  const size = isText ? Math.max(12, element.fontSize * 0.01 * ppm) : 14;

  return (
    <textarea
      ref={field}
      className={`ep-inline-editor${isText ? '' : ' is-room'}`}
      aria-label={t(isText ? 'prop.text' : 'field.label')}
      value={value}
      rows={lines.length}
      spellCheck={false}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => close(true)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') close(false);
        else if (event.key === 'Enter' && !(isText && event.shiftKey)) {
          event.preventDefault();
          close(true);
        }
      }}
      style={{
        ...toScreen(isText ? element.position : interiorPoint(element.polygon)),
        width: `${Math.max(4, ...lines.map((line) => line.length)) + 2}ch`,
        fontSize: size,
        ...(isText && {
          color: element.color,
          fontFamily: element.fontFamily,
          transform: `rotate(${element.rotation ?? 0}deg)`,
        }),
      }}
    />
  );
}

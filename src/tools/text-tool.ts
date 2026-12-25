import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import { activeFloor, snapCursor } from './tool-context';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { t } from '@/utils/i18n';

/** Drops a text label and opens it for typing right away. */
export class TextTool extends BaseTool {
  readonly name = 'text';
  readonly cursor = 'text';

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.snap = snapCursor(world, { altKey: event.altKey });
  }

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    const { point } = snapCursor(world, { altKey: event.altKey });
    const id = useProjectStore.getState().addText({
      floorIndex: activeFloor().index,
      locked: false,
      visible: true,
      position: point,
      text: t('text.default'),
      fontSize: 20,
      fontFamily: '"DM Sans", sans-serif',
      color: '#2c2c2c',
      rotation: 0,
    });
    const ui = useUIStore.getState();
    ui.setTool('select');
    ui.select([id]);
    ui.setEditing(id, true);
  }
}

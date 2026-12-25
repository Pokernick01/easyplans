import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { activeFloor, snapCursor } from './tool-context';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

const MIN_SIZE = 0.05;
const CLICK_SIZE = 1;

/** Draws rectangles, ellipses and triangles by dragging a box. */
export class ShapeTool extends BaseTool {
  readonly name = 'shape';

  private start: Point | null = null;
  private end: Point | null = null;

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
    this.start = this.end = this.snap!.point;
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
  }

  onMouseUp(world: Point, _screen: Point, event: MouseEvent): void {
    if (!this.start) return;
    this.track(world, event);
    const box = this.box()!;
    const clicked = box.width < MIN_SIZE && box.height < MIN_SIZE;
    if (!clicked && (box.width < MIN_SIZE || box.height < MIN_SIZE)) {
      this.cancel();
      return;
    }
    const id = useProjectStore.getState().addShape({
      ...this.style(),
      ...(clicked ? { width: CLICK_SIZE, height: CLICK_SIZE } : { width: box.width, height: box.height }),
      position: box.center,
      rotation: 0,
      floorIndex: activeFloor().index,
      locked: false,
      visible: true,
    });
    this.cancel();
    useUIStore.getState().select([id]);
  }

  touchAction(): 'draw' { return 'draw'; }

  cancel(): boolean {
    super.cancel();
    const busy = this.start !== null;
    this.start = this.end = null;
    return busy;
  }

  getPreview(): ToolPreview | null {
    const box = this.box();
    if (!box) return null;
    return {
      type: 'shape',
      at: { position: box.center, rotation: 0 },
      symbol: { ...this.style(), width: box.width, height: box.height },
    };
  }

  getReadout(): Readout | null {
    const box = this.box();
    if (!box || !this.end) return null;
    const { displayUnit } = useProjectStore.getState().project;
    return {
      at: this.end,
      fields: [
        { label: t('readout.width'), value: formatInUnit(box.width, displayUnit) },
        { label: t('readout.depth'), value: formatInUnit(box.height, displayUnit) },
      ],
    };
  }

  private track(world: Point, event: MouseEvent): void {
    this.snap = snapCursor(world, { altKey: event.altKey });
    if (!this.start) return;
    let { point } = this.snap;
    if (event.shiftKey) {
      // Equal sides, growing toward the cursor.
      const dx = point.x - this.start.x;
      const dy = point.y - this.start.y;
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      point = { x: this.start.x + (dx < 0 ? -side : side), y: this.start.y + (dy < 0 ? -side : side) };
    }
    this.end = point;
  }

  private box() {
    if (!this.start || !this.end) return null;
    return {
      center: { x: (this.start.x + this.end.x) / 2, y: (this.start.y + this.end.y) / 2 },
      width: Math.abs(this.end.x - this.start.x),
      height: Math.abs(this.end.y - this.start.y),
    };
  }

  private style() {
    const { activeShapeKind, shapeDefaults } = useUIStore.getState();
    return { ...shapeDefaults, shapeKind: activeShapeKind };
  }
}

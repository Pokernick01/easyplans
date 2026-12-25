import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { activeFloor, snapCursor, snapStep } from './tool-context';
import { useProjectStore } from '@/store/project-store';
import * as vec from '@/engine/math/vector';
import { roundTo } from '@/engine/snapping/grid';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

const DEFAULT_OFFSET = 0.3;

/** Measures between two points; a third click sets how far away the line sits. */
export class DimensionTool extends BaseTool {
  readonly name = 'dimension';

  private start: Point | null = null;
  private end: Point | null = null;
  private placing = false;
  private offset = DEFAULT_OFFSET;

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
    if (!this.start) {
      this.start = this.end = this.snap!.point;
    } else if (!this.placing) {
      if (vec.distance(this.start, this.end!) > 0.01) this.placing = true;
    } else {
      this.commit();
    }
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
  }

  finish(): boolean {
    if (!this.placing) return this.cancel();
    this.commit();
    return true;
  }

  cancel(): boolean {
    super.cancel();
    const busy = this.start !== null;
    this.start = this.end = null;
    this.placing = false;
    this.offset = DEFAULT_OFFSET;
    return busy;
  }

  getPreview(): ToolPreview | null {
    if (!this.start || !this.end) return null;
    return { type: 'dimension', start: this.start, end: this.end, offset: this.placing ? this.offset : 0 };
  }

  getReadout(): Readout | null {
    if (!this.placing || !this.start || !this.end) return null;
    const { displayUnit } = useProjectStore.getState().project;
    const side = vec.normalize(vec.perpendicular(vec.sub(this.end, this.start)));
    return {
      at: vec.add(vec.midpoint(this.start, this.end), vec.scale(side, this.offset)),
      fields: [{ label: t('readout.offset'), value: formatInUnit(Math.abs(this.offset), displayUnit) }],
    };
  }

  private track(world: Point, event: MouseEvent): void {
    if (this.placing) {
      this.snap = null;
      const side = vec.normalize(vec.perpendicular(vec.sub(this.end!, this.start!)));
      const raw = vec.dot(vec.sub(world, this.start!), side);
      this.offset = event.altKey ? raw : roundTo(raw, snapStep());
      return;
    }
    this.snap = snapCursor(world, event, { origin: this.start ?? undefined });
    if (this.start) this.end = this.snap.point;
  }

  private commit(): void {
    useProjectStore.getState().addDimension({
      floorIndex: activeFloor().index,
      locked: false,
      visible: true,
      start: { ...this.start! },
      end: { ...this.end! },
      offset: this.offset,
      auto: false,
    });
    this.cancel();
  }
}

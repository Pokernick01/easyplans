import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { pixels, snapCursor } from './tool-context';
import { lineAngle } from './typed-line';
import { useProjectStore } from '@/store/project-store';
import { distance } from '@/engine/math/vector';
import { polygonArea } from '@/engine/math/polygon';
import { formatAreaInUnit, formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

/** Reads distances and areas off the plan without adding anything to it. */
export class MeasureTool extends BaseTool {
  readonly name = 'measure';

  private points: Point[] = [];
  private cursorPoint: Point | null = null;
  private done = false;

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    if (this.done) this.cancel();
    this.track(world, event);
    const point = this.snap!.point;
    const first = this.points[0];
    if (this.points.length > 2 && distance(point, first) < 0.01) {
      this.done = true;
      this.cursorPoint = null;
    } else if (!this.points.length || distance(point, this.points[this.points.length - 1]) > 0.001) {
      this.points = [...this.points, point];
    }
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    if (!this.done) this.track(world, event);
  }

  onDoubleClick(): void {
    this.finish();
  }

  finish(): boolean {
    if (this.points.length < 2 || this.done) return this.cancel();
    this.done = true;
    this.cursorPoint = null;
    return true;
  }

  cancel(): boolean {
    super.cancel();
    const busy = this.points.length > 0;
    this.points = [];
    this.cursorPoint = null;
    this.done = false;
    return busy;
  }

  getPreview(): ToolPreview | null {
    const path = this.path();
    return path.length > 1 ? { type: 'measure', points: path, closed: this.closed() } : null;
  }

  getReadout(): Readout | null {
    const path = this.path();
    if (path.length < 2) return null;
    const { displayUnit } = useProjectStore.getState().project;
    const last = path[path.length - 1];
    const previous = path[path.length - 2];
    const closed = this.closed();
    const total = path.reduce((sum, point, i) => sum + (i ? distance(point, path[i - 1]) : 0), 0) +
      (closed ? distance(last, path[0]) : 0);
    if (closed) {
      return {
        at: last,
        fields: [
          { label: t('readout.area'), value: formatAreaInUnit(polygonArea(path), displayUnit) },
          { label: t('readout.perimeter'), value: formatInUnit(total, displayUnit) },
        ],
      };
    }
    return {
      at: last,
      fields: path.length > 2
        ? [
            { label: t('readout.segment'), value: formatInUnit(distance(previous, last), displayUnit) },
            { label: t('readout.total'), value: formatInUnit(total, displayUnit) },
          ]
        : [
            { label: t('readout.length'), value: formatInUnit(total, displayUnit) },
            { label: t('readout.angle'), value: `${lineAngle(previous, last).toFixed(1)}°` },
            { label: 'ΔX', value: formatInUnit(Math.abs(last.x - previous.x), displayUnit) },
            { label: 'ΔY', value: formatInUnit(Math.abs(last.y - previous.y), displayUnit) },
          ],
    };
  }

  private closed(): boolean {
    return this.done && this.points.length > 2;
  }

  private path(): Point[] {
    return this.cursorPoint && !this.done ? [...this.points, this.cursorPoint] : this.points;
  }

  private track(world: Point, event: MouseEvent): void {
    const snap = snapCursor(world, event, { origin: this.points[this.points.length - 1] });
    // The first point is not part of the plan, so check for closing the loop here.
    const first = this.points[0];
    const closes = this.points.length > 2 && distance(world, first) <= pixels(11);
    this.snap = closes ? { point: first, kind: 'endpoint', guides: [] } : snap;
    this.cursorPoint = this.points.length ? this.snap.point : null;
  }
}

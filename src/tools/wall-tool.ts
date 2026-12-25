import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { activeFloor, snapCursor } from './tool-context';
import { TypedLine } from './typed-line';
import { useProjectStore } from '@/store/project-store';
import { asOneChange } from '@/store/history';
import { useUIStore } from '@/store/ui-store';
import { distance } from '@/engine/math/vector';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';
import { MIN_WALL_LENGTH } from '@/utils/constants';

/**
 * Draws walls. In line mode every click adds a wall and carries on from its
 * end, until the outline closes or the user finishes. In rectangle mode two
 * clicks make four walls.
 */
export class WallTool extends BaseTool {
  readonly name = 'wall';

  private start: Point | null = null;
  private end: Point | null = null;
  /** First corner of the current run, to detect a closed outline. */
  private runStart: Point | null = null;
  private runLength = 0;
  private typed = new TypedLine();

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
    const point = this.end ?? this.snap!.point;
    if (!this.start) this.begin(point);
    else this.place(point);
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
  }

  onDoubleClick(): void {
    this.finish();
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (!this.start || !this.end) return false;
    if (event.key === 'Enter' && this.typed.active) {
      this.place(this.resolvedEnd());
      return true;
    }
    return useUIStore.getState().wallMode === 'line' && this.typed.handleKey(event);
  }

  finish(): boolean {
    return this.cancel();
  }

  cancel(): boolean {
    super.cancel();
    const busy = this.start !== null;
    this.start = this.end = this.runStart = null;
    this.runLength = 0;
    this.typed.clear();
    return busy;
  }

  getPreview(): ToolPreview | null {
    if (!this.start || !this.end) return null;
    const { wallDefaults } = useUIStore.getState();
    return { type: 'wall', segments: this.segments(this.start, this.resolvedEnd()), thickness: wallDefaults.thickness };
  }

  getReadout(): Readout | null {
    if (!this.start || !this.end) return null;
    const end = this.resolvedEnd();
    if (useUIStore.getState().wallMode === 'rect') {
      const { displayUnit } = useProjectStore.getState().project;
      return {
        at: end,
        fields: [
          { label: t('readout.width'), value: formatInUnit(Math.abs(end.x - this.start.x), displayUnit) },
          { label: t('readout.depth'), value: formatInUnit(Math.abs(end.y - this.start.y), displayUnit) },
        ],
      };
    }
    return { at: end, fields: this.typed.fields(this.start, end) };
  }

  private track(world: Point, event: MouseEvent): void {
    const rect = useUIStore.getState().wallMode === 'rect';
    // Rectangles need both axes free, so the start is not an angle origin.
    this.snap = rect
      ? snapCursor(world, { altKey: event.altKey }, { corners: false })
      : snapCursor(world, event, { origin: this.start ?? undefined, corners: false });
    if (this.start) this.end = this.snap.point;
  }

  private resolvedEnd(): Point {
    return this.typed.resolve(this.start!, this.end!);
  }

  private begin(point: Point): void {
    this.start = this.runStart = point;
    this.end = point;
    this.runLength = 0;
    this.typed.clear();
  }

  private segments(start: Point, end: Point): Array<{ start: Point; end: Point }> {
    if (useUIStore.getState().wallMode === 'line') return [{ start, end }];
    const corners = [start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }];
    return corners.map((corner, i) => ({ start: corner, end: corners[(i + 1) % 4] }));
  }

  private place(point: Point): void {
    const end = this.typed.active ? this.typed.resolve(this.start!, point) : point;
    const walls = this.segments(this.start!, end).filter((wall) => distance(wall.start, wall.end) >= MIN_WALL_LENGTH);
    if (!walls.length) return;
    const rect = useUIStore.getState().wallMode === 'rect';
    if (rect && walls.length < 4) return;

    const { index } = activeFloor();
    const { wallDefaults } = useUIStore.getState();
    asOneChange(() => {
      for (const wall of walls) {
        useProjectStore.getState().addWall({
          ...wallDefaults, ...wall, floorIndex: index, locked: false, visible: true, openings: [],
        });
      }
    });

    this.runLength += 1;
    const closed = this.runLength > 1 && this.runStart !== null && distance(end, this.runStart) < 0.01;
    if (rect || closed) {
      this.cancel();
      return;
    }
    this.start = this.end = end;
    this.typed.clear();
  }
}

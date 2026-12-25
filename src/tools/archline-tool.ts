import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { activeFloor, snapCursor } from './tool-context';
import { TypedLine } from './typed-line';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { distance } from '@/engine/math/vector';

/** Draws reference lines (axes, lot limits, setbacks), chained end to end. */
export class ArchLineTool extends BaseTool {
  readonly name = 'archline';

  private start: Point | null = null;
  private end: Point | null = null;
  private typed = new TypedLine();

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event);
    if (this.start) this.place(this.end!);
    else this.start = this.end = this.snap!.point;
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
      this.place(this.end);
      return true;
    }
    return this.typed.handleKey(event);
  }

  finish(): boolean {
    return this.cancel();
  }

  cancel(): boolean {
    super.cancel();
    const busy = this.start !== null;
    this.start = this.end = null;
    this.typed.clear();
    return busy;
  }

  getPreview(): ToolPreview | null {
    if (!this.start || !this.end) return null;
    return {
      type: 'archline',
      start: this.start,
      end: this.typed.resolve(this.start, this.end),
      lineStyle: useUIStore.getState().activeArchLineStyle,
    };
  }

  getReadout(): Readout | null {
    if (!this.start || !this.end) return null;
    const end = this.typed.resolve(this.start, this.end);
    return { at: end, fields: this.typed.fields(this.start, end) };
  }

  private track(world: Point, event: MouseEvent): void {
    this.snap = snapCursor(world, event, { origin: this.start ?? undefined });
    if (this.start) this.end = this.snap.point;
  }

  private place(point: Point): void {
    const end = this.typed.resolve(this.start!, point);
    if (distance(this.start!, end) < 0.01) return;
    useProjectStore.getState().addArchLine({
      floorIndex: activeFloor().index,
      locked: false,
      visible: true,
      start: { ...this.start! },
      end: { ...end },
      lineStyle: useUIStore.getState().activeArchLineStyle,
      lineWeight: 0,
    });
    this.start = this.end = end;
    this.typed.clear();
  }
}

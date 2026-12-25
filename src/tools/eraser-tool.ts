import type { Point } from '@/types/geometry';
import { BaseTool } from './base-tool';
import type { ToolPreview } from './base-tool';
import { activeFloor, pixels } from './tool-context';
import { pickElements } from '@/engine/geometry/element-geometry';
import { distance, lerp } from '@/engine/math/vector';
import { beginChange, cancelChange, commitChange } from '@/store/history';
import { useProjectStore } from '@/store/project-store';

/** Removes whatever it touches. Hold and drag to erase several things as one step. */
export class EraserTool extends BaseTool {
  readonly name = 'eraser';

  private erasing = false;
  private target: string | null = null;
  private last: Point | null = null;

  onMouseDown(world: Point): void {
    this.erasing = true;
    beginChange();
    this.last = world;
    this.eraseAt(world);
  }

  onMouseMove(world: Point): void {
    if (this.erasing) this.sweepTo(world);
    this.target = this.pick(world);
  }

  touchAction(): 'draw' { return 'draw'; }

  onMouseUp(world: Point): void {
    if (!this.erasing) return;
    this.sweepTo(world);
    this.erasing = false;
    commitChange();
    this.target = this.pick(world);
  }

  onLeave(): void {
    super.onLeave();
    this.target = null;
  }

  cancel(): boolean {
    super.cancel();
    const busy = this.erasing;
    if (busy) cancelChange();
    this.erasing = false;
    this.target = null;
    return busy;
  }

  getPreview(): ToolPreview | null {
    return this.target ? { type: 'erase', ids: [this.target] } : null;
  }

  private pick(world: Point): string | null {
    const hits = pickElements(activeFloor().elements, world, pixels(4)).filter((el) => !el.locked);
    // Sweeping across a room should not take the room with it.
    const best = this.erasing ? hits.find((el) => el.type !== 'room') : hits[0];
    return best?.id ?? null;
  }

  /** A quick sweep reports few positions, so everything in between is touched too. */
  private sweepTo(world: Point): void {
    const from = this.last ?? world;
    const steps = Math.min(200, Math.ceil(distance(from, world) / pixels(6)));
    for (let i = 1; i <= steps; i++) this.eraseAt(lerp(from, world, i / steps));
    this.last = world;
  }

  private eraseAt(world: Point): void {
    const hits = pickElements(activeFloor().elements, world, pixels(4)).filter((el) => !el.locked);
    const target = this.target ? hits.find((el) => el.id === this.target) ?? hits.find((el) => el.type !== 'room') : hits[0];
    if (!target || (target.type === 'room' && target.id !== this.target)) return;
    useProjectStore.getState().removeElement(activeFloor().index, target.id);
    this.target = null;
  }
}

import type { Point } from '@/types/geometry';
import type { ArchLineStyle, FurnitureItem } from '@/types/elements';
import type { ToolType } from '@/types/tools';
import type { SnapHit } from '@/engine/snapping/object-snap';
import type { DoorSymbol, ShapeSymbol, StairSymbol, WindowSymbol } from '@/renderer/view-renderers/plan-symbols';

interface Placed {
  position: Point;
  rotation: number;
}

/** What a tool is about to do, drawn over the plan until it happens. */
export type ToolPreview =
  | { type: 'wall'; segments: Array<{ start: Point; end: Point }>; thickness: number }
  | { type: 'archline'; start: Point; end: Point; lineStyle: ArchLineStyle }
  | { type: 'dimension'; start: Point; end: Point; offset: number }
  | { type: 'measure'; points: Point[]; closed: boolean }
  | { type: 'door'; wallId: string; position: number; symbol: DoorSymbol }
  | { type: 'window'; wallId: string; position: number; symbol: WindowSymbol }
  | { type: 'stamp'; item: Pick<FurnitureItem, 'stampId' | 'position' | 'rotation' | 'scale' | 'width' | 'depth' | 'flipped'> }
  | { type: 'stair'; at: Placed; symbol: StairSymbol }
  | { type: 'shape'; at: Placed; symbol: ShapeSymbol }
  | { type: 'room'; polygon: Point[]; area: number; taken: boolean }
  | { type: 'marquee'; start: Point; end: Point; crossing: boolean }
  | { type: 'erase'; ids: string[] };

export interface ReadoutField {
  label: string;
  value: string;
  /** The user is typing into this field. */
  active?: boolean;
}

/** Live measurements shown next to the cursor. */
export interface Readout {
  at: Point;
  fields: ReadoutField[];
}

/**
 * A drawing or editing tool. Each one is a small state machine fed by the
 * canvas; the defaults here mean "nothing to do".
 */
export abstract class BaseTool {
  abstract readonly name: ToolType;
  readonly cursor: string = 'crosshair';

  /** Snap under the cursor, for the on-canvas marker. */
  protected snap: SnapHit | null = null;

  onActivate(): void {}
  onDeactivate(): void { this.cancel(); }
  onMouseDown(_world: Point, _screen: Point, _event: MouseEvent): void {}
  onMouseMove(_world: Point, _screen: Point, _event: MouseEvent): void {}
  onMouseUp(_world: Point, _screen: Point, _event: MouseEvent): void {}
  onDoubleClick(_world: Point, _screen: Point, _event: MouseEvent): void {}

  /** Handle a key; return true when the tool used it. */
  onKeyDown(_event: KeyboardEvent): boolean { return false; }

  /** Finish what is in progress (Enter, right click). Returns true if there was something to finish. */
  finish(): boolean { return false; }

  /** Abandon what is in progress. Returns true if there was something to abandon. */
  cancel(): boolean {
    this.snap = null;
    return false;
  }

  /** A menu is about to open for whatever is at this point. */
  onContextMenu(_world: Point): void {}

  /**
   * What one finger does here: `aim` moves the preview and places it on
   * release, `draw` presses right away, `tap` selects or pans.
   */
  touchAction(_world: Point): 'aim' | 'draw' | 'tap' { return 'aim'; }

  /** The pointer left the canvas. */
  onLeave(): void { this.snap = null; }

  getPreview(): ToolPreview | null { return null; }
  getSnap(): SnapHit | null { return this.snap; }
  getReadout(): Readout | null { return null; }
  getCursor(): string { return this.cursor; }
}

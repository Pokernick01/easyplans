import type { Line, Point } from '@/types/geometry';
import type { StampDefinition } from '@/types/library';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { activeFloor, pixels, snapCursor, snapStep } from './tool-context';
import { placeAgainstWall, standsAgainstWall, turnAlongWall } from '@/engine/geometry/furniture-placement';
import { snapBoxToWalls } from '@/engine/snapping/object-snap';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { getStampById } from '@/library/index';
import { roundTo } from '@/engine/snapping/grid';
import { add } from '@/engine/math/vector';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

interface Spot {
  position: Point;
  rotation: number;
  guides: Line[];
}

/** Places furniture and symbols. Pieces with a back turn it to the nearest wall. */
export class StampTool extends BaseTool {
  readonly name = 'stamp';

  private turn = 0;
  private flipped = false;
  private spot: Spot | null = null;
  private lastMove: { world: Point; altKey: boolean } | null = null;

  onActivate(): void {
    this.turn = 0;
    this.flipped = false;
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event.altKey);
  }

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    const ui = useUIStore.getState();
    if (!ui.activeStampId) {
      ui.showPanel('library');
      ui.notify(t('hint.chooseStamp'));
      return;
    }
    this.track(world, event.altKey);
    if (this.spot) placeFurnitureStamp(this.spot.position, ui.activeStampId, this.spot.rotation, this.flipped);
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey) return false;
    const key = event.key.toLowerCase();
    if (key === 'r') this.turn = (this.turn + (event.shiftKey ? 15 : 90)) % 360;
    else if (key === 'f') this.flipped = !this.flipped;
    else return false;
    if (this.lastMove) this.track(this.lastMove.world, this.lastMove.altKey);
    return true;
  }

  onLeave(): void {
    super.onLeave();
    this.spot = null;
    this.lastMove = null;
  }

  cancel(): boolean {
    super.cancel();
    this.spot = null;
    this.lastMove = null;
    return false;
  }

  getPreview(): ToolPreview | null {
    const stamp = this.stamp();
    if (!stamp || !this.spot) return null;
    const { position, rotation } = this.spot;
    return {
      type: 'stamp',
      item: { stampId: stamp.id, position, rotation, scale: 1, width: stamp.width, depth: stamp.depth, flipped: this.flipped },
    };
  }

  getReadout(): Readout | null {
    const stamp = this.stamp();
    if (!stamp || !this.spot) return null;
    const { displayUnit } = useProjectStore.getState().project;
    return {
      at: this.spot.position,
      fields: [{
        label: t('readout.size'),
        value: `${formatInUnit(stamp.width, displayUnit)} × ${formatInUnit(stamp.depth, displayUnit)}`,
      }],
    };
  }

  private stamp(): StampDefinition | undefined {
    const { activeStampId } = useUIStore.getState();
    return activeStampId ? getStampById(activeStampId) : undefined;
  }

  private track(world: Point, altKey: boolean): void {
    this.lastMove = { world, altKey };
    this.spot = this.find(world, altKey);
    this.snap = this.spot?.guides.length ? { point: this.spot.position, kind: 'none', guides: this.spot.guides } : null;
  }

  private find(world: Point, altKey: boolean): Spot | null {
    const stamp = this.stamp();
    if (!stamp) return null;
    if (altKey || !useUIStore.getState().snapEnabled) return { position: world, rotation: this.turn, guides: [] };

    const { elements } = activeFloor();
    const step = snapStep();
    if (standsAgainstWall(stamp)) {
      const placed = placeAgainstWall(
        world, stamp, this.turn + turnAlongWall(stamp), elements, { step, reach: Math.max(0.15, pixels(12)) },
      );
      if (placed) return placed;
    }
    const position = { x: roundTo(world.x, step), y: roundTo(world.y, step) };
    const box = { center: position, width: stamp.width, height: stamp.depth, rotation: this.turn };
    const wall = snapBoxToWalls(box, elements, pixels(10));
    return wall
      ? { position: add(position, wall.delta), rotation: this.turn, guides: wall.guides }
      : { position, rotation: this.turn, guides: [] };
  }
}

/** Snap a position to the grid. */
export function snapStampPosition(world: Point): Point {
  return snapCursor(world, {}, { elements: {} }).point;
}

/** Place a furniture stamp on the active floor. */
export function placeFurnitureStamp(position: Point, stampId: string, rotation: number, flipped = false): string {
  const stamp = getStampById(stampId);
  return useProjectStore.getState().addFurniture({
    floorIndex: activeFloor().index,
    locked: false,
    visible: true,
    stampId,
    position: { ...position },
    rotation,
    scale: 1,
    width: stamp?.width ?? 1,
    depth: stamp?.depth ?? 1,
    ...(flipped && { flipped }),
  });
}

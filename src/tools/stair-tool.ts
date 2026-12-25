import type { Line, Point } from '@/types/geometry';
import type { StairStyle } from '@/types/elements';
import { BaseTool } from './base-tool';
import type { Readout, ToolPreview } from './base-tool';
import { activeFloor, pixels, snapStep } from './tool-context';
import { snapBoxToWalls } from '@/engine/snapping/object-snap';
import { roundTo } from '@/engine/snapping/grid';
import { rotateAbout } from '@/engine/geometry/element-geometry';
import { add } from '@/engine/math/vector';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { DEFAULT_FLOOR_HEIGHT } from '@/utils/constants';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

const TARGET_RISER = 0.175;
const GOING = 0.28;
const LANDING = 1;

/** A stair that climbs the whole floor with comfortable steps. */
export function stairForHeight(style: StairStyle, floorHeight: number) {
  const treads = Math.max(3, Math.round(floorHeight / TARGET_RISER));
  const flight = (steps: number) => Math.round(steps * GOING * 100) / 100;
  const size: Record<StairStyle, { width: number; length: number }> = {
    straight: { width: 1, length: flight(treads) },
    'l-shaped': { width: 1, length: 3 },
    'u-shaped': { width: 2.1, length: flight(Math.ceil(treads / 2)) + LANDING },
    spiral: { width: 2, length: 2 },
    winder: { width: 1, length: 3 },
    curved: { width: 1.5, length: 3 },
  };
  return { ...size[style], treads, riserHeight: Math.round((floorHeight / treads) * 1e4) / 1e4, landingDepth: LANDING };
}

/** Places stairs sized to the height of the floor. */
export class StairTool extends BaseTool {
  readonly name = 'stair';

  private rotation = 0;
  private flipH = false;
  private flipV = false;
  private center: Point | null = null;
  private guides: Line[] = [];
  private lastMove: { world: Point; altKey: boolean } | null = null;

  onActivate(): void {
    this.rotation = 0;
    this.flipH = this.flipV = false;
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event.altKey);
  }

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event.altKey);
    const id = useProjectStore.getState().addStair({
      ...this.symbol(),
      floorIndex: activeFloor().index,
      locked: false,
      visible: true,
      position: this.corner(),
      rotation: this.rotation,
    });
    const ui = useUIStore.getState();
    ui.setTool('select');
    ui.select([id]);
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey) return false;
    const key = event.key.toLowerCase();
    if (key === 'r') this.rotation = (this.rotation + (event.shiftKey ? 15 : 90)) % 360;
    else if (key === 'f') this.flipH = !this.flipH;
    else if (key === 'g') this.flipV = !this.flipV;
    else return false;
    if (this.lastMove) this.track(this.lastMove.world, this.lastMove.altKey);
    return true;
  }

  onLeave(): void {
    super.onLeave();
    this.center = null;
    this.lastMove = null;
  }

  cancel(): boolean {
    super.cancel();
    this.center = null;
    this.lastMove = null;
    return false;
  }

  getPreview(): ToolPreview | null {
    if (!this.center) return null;
    return { type: 'stair', at: { position: this.corner(), rotation: this.rotation }, symbol: this.symbol() };
  }

  getReadout(): Readout | null {
    if (!this.center) return null;
    const { displayUnit } = useProjectStore.getState().project;
    const stair = this.symbol();
    return {
      at: this.center,
      fields: [
        { label: t('readout.size'), value: `${formatInUnit(stair.width, displayUnit)} × ${formatInUnit(stair.length, displayUnit)}` },
        { label: t('readout.steps'), value: String(stair.treads) },
      ],
    };
  }

  private symbol() {
    const { floors, activeFloorIndex } = useProjectStore.getState().project;
    const style = useUIStore.getState().activeStairStyle;
    return {
      ...stairForHeight(style, floors[activeFloorIndex]?.height ?? DEFAULT_FLOOR_HEIGHT),
      stairStyle: style,
      direction: 'up' as const,
      flipH: this.flipH,
      flipV: this.flipV,
    };
  }

  /** Stairs are stored by their corner, but placed by their center. */
  private corner(): Point {
    const { width, length } = this.symbol();
    const center = this.center!;
    return rotateAbout({ x: center.x - width / 2, y: center.y - length / 2 }, center, this.rotation);
  }

  private track(world: Point, altKey: boolean): void {
    this.lastMove = { world, altKey };
    this.guides = [];
    this.center = world;
    if (!altKey && useUIStore.getState().snapEnabled) {
      const step = snapStep();
      const { width, length } = this.symbol();
      const center = { x: roundTo(world.x, step), y: roundTo(world.y, step) };
      const wall = snapBoxToWalls({ center, width, height: length, rotation: this.rotation }, activeFloor().elements, pixels(12));
      this.center = wall ? add(center, wall.delta) : center;
      this.guides = wall?.guides ?? [];
    }
    this.snap = this.guides.length ? { point: this.center, kind: 'none', guides: this.guides } : null;
  }
}

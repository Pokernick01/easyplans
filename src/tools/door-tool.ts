import type { DoorStyle } from '@/types/elements';
import type { OpeningSpot } from '@/engine/geometry/opening-placement';
import type { ToolPreview } from './base-tool';
import { OpeningTool } from './opening-tool';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { DEFAULT_DOOR_HEIGHT, DEFAULT_DOOR_WIDTH } from '@/utils/constants';

const WIDTHS: Record<DoorStyle, number> = {
  single: DEFAULT_DOOR_WIDTH, double: 1.6, sliding: 1.8, pocket: 0.9, folding: 1.6, revolving: 2,
};

/** Places doors on walls. The leaf opens toward the side the cursor is on. */
export class DoorTool extends OpeningTool {
  readonly name = 'door';

  private flipped = false;
  private hinge: 'start' | 'end' = 'start';

  onKeyDown(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey) return false;
    const key = event.key.toLowerCase();
    if (key === 'f') this.flipped = !this.flipped;
    else if (key === 'g') this.hinge = this.hinge === 'start' ? 'end' : 'start';
    else return false;
    this.refresh();
    return true;
  }

  getPreview(): ToolPreview | null {
    if (!this.spot) return null;
    return { type: 'door', wallId: this.spot.wallId, position: this.spot.position, symbol: this.symbol(this.spot) };
  }

  protected width(): number {
    return WIDTHS[useUIStore.getState().activeDoorStyle];
  }

  protected place(spot: OpeningSpot, floorIndex: number): void {
    useProjectStore.getState().addDoor({
      ...this.symbol(spot),
      floorIndex,
      locked: false,
      visible: true,
      wallId: spot.wallId,
      position: spot.position,
      height: DEFAULT_DOOR_HEIGHT,
    });
  }

  private symbol(spot: OpeningSpot) {
    const right = (spot.side === 1) !== this.flipped;
    return {
      width: this.width(),
      swing: right ? 'right' as const : 'left' as const,
      flipSide: false,
      hinge: this.hinge,
      openAngle: 90,
      doorStyle: useUIStore.getState().activeDoorStyle,
    };
  }
}

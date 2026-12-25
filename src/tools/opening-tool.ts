import type { Point } from '@/types/geometry';
import type { Wall } from '@/types/elements';
import { BaseTool } from './base-tool';
import type { Readout } from './base-tool';
import { activeFloor, pixels, snapStep } from './tool-context';
import { findOpeningSpot, openingGaps } from '@/engine/geometry/opening-placement';
import type { OpeningSpot } from '@/engine/geometry/opening-placement';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { inWallFrame } from '@/engine/geometry/wall-outline';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

/** Shared behavior of doors and windows: find a spot on a wall, preview it, place it. */
export abstract class OpeningTool extends BaseTool {
  protected spot: OpeningSpot | null = null;
  private lastMove: { world: Point; altKey: boolean } | null = null;

  protected abstract width(): number;
  protected abstract place(spot: OpeningSpot, floorIndex: number): void;

  onMouseDown(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event.altKey);
    if (!this.spot) {
      const walls = Object.values(activeFloor().elements).some((el) => el.type === 'wall');
      useUIStore.getState().notify(t(walls ? 'hint.openingNeedsWall' : 'hint.drawWallsFirst'));
      return;
    }
    this.place(this.spot, activeFloor().index);
    // Show the next free spot, not one on top of what was just placed.
    this.track(world, event.altKey);
  }

  onMouseMove(world: Point, _screen: Point, event: MouseEvent): void {
    this.track(world, event.altKey);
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

  getReadout(): Readout | null {
    if (!this.spot) return null;
    const { elements } = activeFloor();
    const wall = elements[this.spot.wallId] as Wall | undefined;
    if (wall?.type !== 'wall') return null;
    const { displayUnit } = useProjectStore.getState().project;
    const gaps = openingGaps(wall, { position: this.spot.position, width: this.width() }, elements);
    return {
      at: inWallFrame(wall, this.spot.position, { x: 0, y: this.spot.side * wall.thickness }),
      fields: [
        { label: t('readout.width'), value: formatInUnit(this.width(), displayUnit) },
        { label: t('readout.gaps'), value: `${formatInUnit(gaps.start, displayUnit)} | ${formatInUnit(gaps.end, displayUnit)}` },
      ],
    };
  }

  private track(world: Point, altKey: boolean): void {
    this.lastMove = { world, altKey };
    const snap = useUIStore.getState().snapEnabled && !altKey ? { step: snapStep(), reach: pixels(8) } : null;
    this.spot = findOpeningSpot(world, { width: this.width() }, activeFloor().elements, pixels(28), snap);
  }

  /** Recompute the preview after a setting changes under a resting cursor. */
  protected refresh(): void {
    if (this.lastMove) this.track(this.lastMove.world, this.lastMove.altKey);
  }
}

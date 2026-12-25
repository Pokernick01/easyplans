import type { Point } from '@/types/geometry';
import type { Wall } from '@/types/elements';
import type { Elements } from '@/engine/geometry/floor-edits';
import { gridSteps } from '@/engine/snapping/grid';
import { snapPoint } from '@/engine/snapping/object-snap';
import type { SnapHit, SnapSettings } from '@/engine/snapping/object-snap';
import { withFloorBelow } from '@/store/floor-below';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { wallsOf } from '@/engine/geometry/room-sync';

/** Screen pixels per meter at a zoom of 1; must match the camera. */
export const BASE_PIXELS_PER_METER = 100;

export function pixelsPerMeter(): number {
  return useUIStore.getState().zoom * BASE_PIXELS_PER_METER;
}

/** Convert a distance on screen to meters. */
export function pixels(count: number): number {
  return count / pixelsPerMeter();
}

export function activeFloor(): { index: number; elements: Elements } {
  const { project } = useProjectStore.getState();
  const index = project.activeFloorIndex;
  return { index, elements: project.floors[index]?.elements ?? {} };
}

export function activeWalls(): Wall[] {
  return wallsOf(activeFloor().elements).filter((wall) => wall.visible);
}

export function snapStep(): number {
  const { project } = useProjectStore.getState();
  return gridSteps(pixelsPerMeter(), project.displayUnit, useUIStore.getState().gridSize).snap;
}

/** Snap a cursor position using the current settings. Holding Alt turns snapping off. */
export function snapCursor(
  world: Point,
  event: { shiftKey?: boolean; altKey?: boolean },
  options: Partial<Pick<SnapSettings, 'origin' | 'exclude' | 'elements' | 'corners'>> = {},
): SnapHit {
  const ui = useUIStore.getState();
  return snapPoint(world, {
    elements: withFloorBelow(activeFloor().elements),
    pixelsPerMeter: pixelsPerMeter(),
    step: snapStep(),
    enabled: ui.snapEnabled && !event.altKey,
    // Shift flips the ortho setting for as long as it is held.
    ortho: ui.orthoEnabled !== Boolean(event.shiftKey),
    ...options,
  });
}

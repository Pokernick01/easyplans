import type { Point } from '@/types/geometry';
import type { Door, Wall, Window } from '@/types/elements';
import type { Elements } from './floor-edits';
import * as vec from '@/engine/math/vector';
import { nearestPointOnSegment, segmentLength } from '@/engine/math/line';
import { roundTo } from '@/engine/snapping/grid';
import { isOpening } from './floor-edits';
import { wallsOf } from './room-sync';

export interface OpeningSpot {
  wallId: string;
  /** Center of the opening along the wall, 0 to 1. */
  position: number;
  /** Side of the wall the cursor is on: 1 is to the right of its direction on screen. */
  side: 1 | -1;
}

/** How far the wall that meets this end covers it, so distances start at the visible corner. */
function endInset(wall: Wall, which: 'start' | 'end', walls: Wall[]): number {
  const point = wall[which];
  const direction = vec.normalize(vec.sub(wall.end, wall.start));
  let inset = 0;
  for (const other of walls) {
    if (other.id === wall.id || nearestPointOnSegment(point, other).distance > other.thickness / 2 + 0.01) continue;
    const slant = Math.abs(vec.cross(direction, vec.normalize(vec.sub(other.end, other.start))));
    if (slant > 0.3) inset = Math.max(inset, other.thickness / 2 / slant);
  }
  return inset;
}

/** Clear wall on each side of an opening, up to the next opening or the corner. */
export function openingGaps(
  wall: Wall, opening: { id?: string; position: number; width: number }, elements: Elements,
): { start: number; end: number } {
  const length = segmentLength(wall);
  const walls = wallsOf(elements);
  const from = opening.position * length - opening.width / 2;
  const to = from + opening.width;
  let start = from - endInset(wall, 'start', walls);
  let end = length - endInset(wall, 'end', walls) - to;
  for (const el of Object.values(elements)) {
    if (!isOpening(el) || el.wallId !== wall.id || el.id === opening.id) continue;
    const center = el.position * length;
    if (center < from) start = Math.min(start, from - center - el.width / 2);
    else end = Math.min(end, center - el.width / 2 - to);
  }
  return { start: Math.max(0, start), end: Math.max(0, end) };
}

/**
 * Where an opening ends up when it is pushed along a wall: centered or a round
 * distance from a corner when close to one, and never on top of another opening.
 * Returns null when it does not fit.
 */
export function slideOpening(
  wall: Wall,
  opening: { id?: string; width: number },
  along: number,
  elements: Elements,
  snap: { step: number; reach: number } | null,
): number | null {
  const length = segmentLength(wall);
  const { width } = opening;
  if (length < width) return null;
  const walls = wallsOf(elements);
  let low = endInset(wall, 'start', walls) + width / 2;
  let high = length - endInset(wall, 'end', walls) - width / 2;
  if (low > high) {
    low = width / 2;
    high = length - width / 2;
  }

  const blocked = Object.values(elements)
    .filter((el): el is Door | Window => isOpening(el) && el.wallId === wall.id && el.id !== opening.id)
    .map((el) => ({ from: el.position * length - (el.width + width) / 2, to: el.position * length + (el.width + width) / 2 }));
  const free = (at: number) => at >= low - 1e-6 && at <= high + 1e-6 &&
    blocked.every(({ from, to }) => at <= from + 1e-6 || at >= to - 1e-6);

  let center = Math.min(high, Math.max(low, along));
  if (snap) {
    const middle = (low + high) / 2;
    if (Math.abs(center - middle) <= snap.reach) center = middle;
    else if (center < middle) center = low + roundTo(center - low, snap.step);
    else center = high - roundTo(high - center, snap.step);
    center = Math.min(high, Math.max(low, center));
  }
  if (!free(center)) {
    const edges = [low, high, ...blocked.flatMap(({ from, to }) => [from, to])].filter(free);
    if (!edges.length) return null;
    center = edges.reduce((best, edge) => (Math.abs(edge - along) < Math.abs(best - along) ? edge : best));
  }
  return center / length;
}

/** The best place near the cursor for an opening. */
export function findOpeningSpot(
  cursor: Point,
  opening: { id?: string; width: number },
  elements: Elements,
  reach: number,
  snap: { step: number; reach: number } | null,
): OpeningSpot | null {
  const nearby = wallsOf(elements)
    .filter((wall) => wall.visible)
    .map((wall) => ({ wall, hit: nearestPointOnSegment(cursor, wall) }))
    .filter(({ wall, hit }) => hit.distance <= wall.thickness / 2 + reach)
    .sort((a, b) => a.hit.distance - b.hit.distance);
  for (const { wall, hit } of nearby) {
    const position = slideOpening(wall, opening, hit.t * segmentLength(wall), elements, snap);
    if (position === null) continue;
    const side = vec.cross(vec.sub(wall.end, wall.start), vec.sub(cursor, wall.start)) >= 0 ? 1 : -1;
    return { wallId: wall.id, position, side };
  }
  return null;
}

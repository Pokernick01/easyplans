import type { Line, Point } from '@/types/geometry';
import type { StampDefinition } from '@/types/library';
import type { Elements } from './floor-edits';
import * as vec from '@/engine/math/vector';
import { nearestPointOnSegment, segmentLength } from '@/engine/math/line';
import { roundTo } from '@/engine/snapping/grid';
import { snapBoxToWalls } from '@/engine/snapping/object-snap';
import { wallsOf } from './room-sync';

/** Pieces that belong in the middle of a room even though their category lines up with walls. */
const FREE_STANDING = new Set(['dining-table', 'dining-table-round', 'coffee-table', 'chair', 'armchair', 'ironing-board']);
const WALL_MOUNTED = new Set(['painting', 'mirror', 'clock', 'curtain', 'wall-sconce']);

/** Whether a piece should turn its back to a nearby wall when it is placed. */
export function standsAgainstWall(stamp: Pick<StampDefinition, 'id' | 'category'>): boolean {
  if (WALL_MOUNTED.has(stamp.id)) return true;
  return ['furniture', 'bathroom', 'kitchen', 'laundry'].includes(stamp.category) && !FREE_STANDING.has(stamp.id);
}

/** Turn that lays a piece along the wall. The curtain is drawn lengthwise, so its short side is not its back. */
export function turnAlongWall(stamp: Pick<StampDefinition, 'id'>): number {
  return stamp.id === 'curtain' ? 90 : 0;
}

export interface Placement {
  position: Point;
  rotation: number;
  guides: Line[];
}

/**
 * Put a piece against the wall nearest the cursor, facing into the room.
 * `turn` is an extra rotation asked for by the user. Returns null when no wall
 * is close enough.
 */
export function placeAgainstWall(
  cursor: Point,
  size: { width: number; depth: number },
  turn: number,
  elements: Elements,
  options: { step: number; reach: number },
): Placement | null {
  const angle = (turn * Math.PI) / 180;
  const half = Math.abs(Math.sin(angle) * size.width) / 2 + Math.abs(Math.cos(angle) * size.depth) / 2;

  let best: { gap: number; wall: ReturnType<typeof wallsOf>[number]; along: number; normal: Point } | null = null;
  for (const wall of wallsOf(elements)) {
    const length = segmentLength(wall);
    if (!wall.visible || length < 1e-6) continue;
    const hit = nearestPointOnSegment(cursor, wall);
    const gap = hit.distance - wall.thickness / 2 - half;
    if (hit.t <= 0 || hit.t >= 1 || gap > options.reach || (best && gap >= best.gap)) continue;
    const direction = vec.normalize(vec.sub(wall.end, wall.start));
    const side = vec.cross(direction, vec.sub(cursor, wall.start)) >= 0 ? 1 : -1;
    best = { gap, wall, along: hit.t * length, normal: vec.scale(vec.perpendicular(direction), side) };
  }
  if (!best) return null;

  const { wall, normal } = best;
  const direction = vec.normalize(vec.sub(wall.end, wall.start));
  const base = vec.add(wall.start, vec.scale(normal, wall.thickness / 2 + half));
  // Symbols are drawn with their back along the top edge, facing down (+y).
  const facing = (Math.atan2(-normal.x, normal.y) * 180) / Math.PI;
  const rotation = (((Math.round((facing + turn) * 1000) / 1000) % 360) + 360) % 360;
  const position = vec.add(base, vec.scale(direction, roundTo(best.along, options.step)));

  // Slide into the corner when a neighboring wall is close.
  const box = { center: position, width: size.width, height: size.depth, rotation };
  const corner = snapBoxToWalls(box, elements, options.reach, new Set([wall.id]));
  if (!corner) return { position, rotation, guides: [] };
  const slide = vec.scale(direction, vec.dot(corner.delta, direction));
  return { position: vec.add(position, slide), rotation, guides: corner.guides };
}

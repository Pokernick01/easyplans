import type { Point } from '@/types/geometry';
import type { Door, Wall, Window } from '@/types/elements';
import * as vec from '@/engine/math/vector';
import { polygonBounds } from '@/engine/math/polygon';
import { buildWallOutlines, inWallFrame } from './wall-outline';

export interface AutoDimension {
  start: Point;
  end: Point;
  offset: number;
}

const FIRST_ROW = 0.6;
const ROW_GAP = 0.5;
const MIN_SPAN = 0.05;

type Side = 'top' | 'bottom' | 'left' | 'right';

/**
 * Dimension strings around a plan, as drafters lay them out: openings closest to
 * the building, then wall faces, then the overall size.
 */
export function exteriorDimensions(walls: Wall[], openings: Array<Door | Window>): AutoDimension[] {
  const outlines = buildWallOutlines(walls, []).flatMap((group) => group.shape.flatMap(([outer]) => outer.map(([x, y]) => ({ x, y }))));
  if (!outlines.length) return [];
  const bounds = polygonBounds(outlines);
  const edges: Record<Side, number> = {
    top: bounds.y, bottom: bounds.y + bounds.height, left: bounds.x, right: bounds.x + bounds.width,
  };
  const byId = new Map(walls.map((wall) => [wall.id, wall]));
  const result: AutoDimension[] = [];

  for (const side of ['top', 'left', 'bottom', 'right'] as const) {
    const horizontal = side === 'top' || side === 'bottom';
    const along = horizontal ? 'x' : 'y';
    const across = horizontal ? 'y' : 'x';
    const edge = edges[side];
    const low = horizontal ? bounds.x : bounds.y;
    const high = low + (horizontal ? bounds.width : bounds.height);

    // Walls lying on this side of the building, and the ones that run into them.
    const outer = walls.filter((wall) => Math.abs(wall.start[across] - wall.end[across]) < 0.01 &&
      Math.abs(wall.start[across] - edge) <= wall.thickness / 2 + 0.02);
    if (!outer.length && (side === 'bottom' || side === 'right')) continue;

    const jambs = openings.flatMap((opening) => {
      const wall = byId.get(opening.wallId);
      if (!wall || !opening.visible || !outer.includes(wall)) return [];
      return [-1, 1].map((end) => inWallFrame(wall, opening.position, { x: (end * opening.width) / 2, y: 0 })[along]);
    });
    const partitions = walls
      .filter((wall) => Math.abs(wall.start[along] - wall.end[along]) < 0.01 &&
        [wall.start, wall.end].some((point) => outer.some((other) =>
          Math.abs(point[across] - other.start[across]) <= other.thickness / 2 + 0.02 &&
          point[along] >= Math.min(other.start[along], other.end[along]) - 0.02 &&
          point[along] <= Math.max(other.start[along], other.end[along]) + 0.02)))
      .map((wall) => wall.start[along])
      .filter((at) => at - low > 0.3 && high - at > 0.3);

    const rows = [
      jambs.length ? stops([low, high, ...jambs]) : [],
      partitions.length ? stops([low, high, ...partitions]) : [],
      // The overall size repeats on opposite sides only when those have their own detail.
      side === 'top' || side === 'left' || jambs.length || partitions.length ? [low, high] : [],
    ].filter((row) => row.length > 1);

    rows.forEach((row, i) => {
      const distance = FIRST_ROW + ROW_GAP * i;
      for (let k = 0; k + 1 < row.length; k++) {
        if (row[k + 1] - row[k] < MIN_SPAN) continue;
        const start = horizontal ? { x: row[k], y: edge } : { x: edge, y: row[k] };
        const end = horizontal ? { x: row[k + 1], y: edge } : { x: edge, y: row[k + 1] };
        // Positive offsets go along the perpendicular of start to end.
        const outward = side === 'top' || side === 'left' ? -1 : 1;
        const normal = vec.perpendicular(vec.sub(end, start))[across];
        result.push({ start, end, offset: distance * outward * Math.sign(normal) });
      }
    });
  }
  return result;
}

/** Sorted positions with near-duplicates merged. */
function stops(values: number[]): number[] {
  return values.sort((a, b) => a - b).filter((value, i, list) => i === 0 || value - list[i - 1] > 0.01);
}

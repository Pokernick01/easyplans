import type { Point, Rect } from '@/types/geometry';
import { pointInPolygon, polygonBounds } from '@/engine/math/polygon';
import { interiorPoint } from './room-sync';

const TRIES = 16;
/** Outlines run along the middle of the walls, so this much of each side is masonry. */
const WALL = 0.08;

const sharedWidth = (a: Rect, b: Rect) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
const sharedHeight = (a: Rect, b: Rect) => Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);

export const rectsOverlap = (a: Rect, b: Rect) => sharedWidth(a, b) > 0 && sharedHeight(a, b) > 0;

/**
 * Where to write a label of this size in a room: the middle, or the closest place
 * to it that nothing else is standing on. A crowded room gets the least covered one.
 */
export function labelSpot(polygon: Point[], size: { width: number; height: number }, obstacles: Rect[]): Point {
  const middle = interiorPoint(polygon);
  const { width, height } = size;
  const covered = ({ x, y }: Point) => {
    const box = { x: x - width / 2, y: y - height / 2, width, height };
    return obstacles.reduce((sum, item) => sum + (rectsOverlap(box, item) ? sharedWidth(box, item) * sharedHeight(box, item) : 0), 0);
  };

  let best = middle;
  let bestCovered = covered(middle);
  let bestDistance = 0;
  if (bestCovered === 0) return middle;

  const bounds = polygonBounds(polygon);
  for (let i = 0; i <= TRIES; i++) {
    for (let k = 0; k <= TRIES; k++) {
      const point = {
        x: bounds.x + WALL + width / 2 + ((bounds.width - width - 2 * WALL) * i) / TRIES,
        y: bounds.y + WALL + height / 2 + ((bounds.height - height - 2 * WALL) * k) / TRIES,
      };
      const area = covered(point);
      const distance = Math.hypot(point.x - middle.x, point.y - middle.y);
      if (area > bestCovered + 1e-9 || (area > bestCovered - 1e-9 && distance >= bestDistance)) continue;
      const [left, top, right, bottom] = [point.x - width / 2, point.y - height / 2, point.x + width / 2, point.y + height / 2];
      const inside = [[left, top], [right, top], [right, bottom], [left, bottom]]
        .every(([cx, cy]) => pointInPolygon({ x: cx, y: cy }, polygon));
      if (!inside) continue;
      best = point;
      bestCovered = area;
      bestDistance = distance;
    }
  }
  return best;
}

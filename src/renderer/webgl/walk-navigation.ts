import { detectRooms } from '@/engine/geometry/room-detection';
import type { PlanModel } from '@/engine/geometry/plan-model';
import { pointInPolygon, polygonBounds, polygonCentroid } from '@/engine/math/polygon';
import type { Door } from '@/types/elements';
import type { Point, Rect } from '@/types/geometry';
import { defaultDoorOpen } from './walk-doors';
import { wallOpenings } from './wall-openings';

export const WALK_EYE_HEIGHT = 1.62;
const RADIUS = 0.17;
const FRAME_CLEARANCE = 0.045;
const MAX_STEP = 0.07;

/** Pieces a person walks over, under or past: rugs, ceiling lights and things hung on a wall. */
const OUT_OF_THE_WAY = new Set([
  'rug-rectangular', 'rug-round', 'parking-spot',
  'ceiling-lamp', 'chandelier', 'recessed-light', 'pendant-light', 'track-light', 'light-dome',
  'painting', 'mirror', 'clock', 'wall-sconce', 'curtain',
]);

interface Footprint {
  center: Point;
  direction: Point;
  halfWidth: number;
  halfDepth: number;
}

function rectangle(center: Point, width: number, depth: number, radians: number): Footprint {
  return { center, direction: { x: Math.cos(radians), y: Math.sin(radians) }, halfWidth: width / 2, halfDepth: depth / 2 };
}

function hits(box: Footprint, point: Point): boolean {
  const x = point.x - box.center.x;
  const y = point.y - box.center.y;
  const u = Math.max(0, Math.abs(x * box.direction.x + y * box.direction.y) - box.halfWidth);
  const v = Math.max(0, Math.abs(-x * box.direction.y + y * box.direction.x) - box.halfDepth);
  return u * u + v * v < RADIUS * RADIUS;
}

export interface NavigationOptions {
  doorOpen?: (door: Door) => boolean;
  stairOutlines?: Point[][];
  linkedStairIds?: string[];
}

function nearOutline(polygon: Point[], point: Point) {
  if (pointInPolygon(point, polygon)) return true;
  return polygon.some((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    if (length === 0) return false;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length));
    return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t) < RADIUS;
  });
}

export function buildWalkNavigation(plan: PlanModel, bounds: Rect, options: NavigationOptions = {}) {
  const doorOpen = options.doorOpen ?? defaultDoorOpen;
  const walls = plan.walls.filter((wall) => wall.visible);
  const blockers: Footprint[] = [];
  for (const wall of walls) {
    const dx = wall.end.x - wall.start.x;
    const dy = wall.end.y - wall.start.y;
    const length = Math.hypot(dx, dy);
    if (length <= 0.001 || wall.thickness <= 0 || wall.height <= 0) continue;
    const angle = Math.atan2(dy, dx);
    const openings = wallOpenings(wall, length, wall.height, plan.doors)
      .filter(({ element, start, end, top }) =>
        element.type === 'door' && element.doorStyle !== 'revolving' && doorOpen(element) &&
        top >= WALK_EYE_HEIGHT + 0.085 && end - start > 2 * (RADIUS + FRAME_CLEARANCE))
      .sort((a, b) => a.start - b.start);
    const putWall = (start: number, end: number) => {
      if (end <= start) return;
      const t = (start + end) / (2 * length);
      blockers.push(rectangle({ x: wall.start.x + t * dx, y: wall.start.y + t * dy }, end - start, wall.thickness, angle));
    };
    let solidFrom = 0;
    for (const opening of openings) {
      putWall(solidFrom, opening.start + FRAME_CLEARANCE);
      solidFrom = Math.max(solidFrom, opening.end - FRAME_CLEARANCE);
    }
    putWall(solidFrom, length);
  }

  for (const item of plan.furniture) {
    if (!item.visible || !item.position || item.width <= 0 || item.depth <= 0 || item.scale <= 0) continue;
    if (OUT_OF_THE_WAY.has(item.stampId)) continue;
    const landscape = item.stampId.startsWith('tree-');
    const width = item.width * item.scale;
    const depth = item.depth * item.scale;
    blockers.push(rectangle(item.position, landscape ? Math.min(0.34, width) : width,
      landscape ? Math.min(0.34, depth) : depth, (item.rotation ?? 0) * Math.PI / 180));
  }

  for (const stair of plan.stairs) {
    if (!stair.visible || options.linkedStairIds?.includes(stair.id) || !stair.position || stair.width <= 0 || stair.length <= 0) continue;
    const angle = (stair.rotation ?? 0) * Math.PI / 180;
    const center = {
      x: stair.position.x + (stair.width * Math.cos(angle) - stair.length * Math.sin(angle)) / 2,
      y: stair.position.y + (stair.width * Math.sin(angle) + stair.length * Math.cos(angle)) / 2,
    };
    blockers.push(rectangle(center, stair.width, stair.length, angle));
  }

  const margin = 0.04;
  const allowed = (point: Point) =>
    point.x >= bounds.x + margin && point.x <= bounds.x + bounds.width - margin &&
    point.y >= bounds.y + margin && point.y <= bounds.y + bounds.height - margin &&
    !blockers.some((box) => hits(box, point)) &&
    !options.stairOutlines?.some((polygon) => nearOutline(polygon, point));

  function canReach(from: Point, to: Point): boolean {
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / MAX_STEP);
    for (let i = 1; i <= steps; i++) {
      if (!allowed({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps })) return false;
    }
    return true;
  }

  function move(from: Point, delta: Point): Point {
    let current = { ...from };
    const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.y) / MAX_STEP));
    for (let i = 0; i < steps; i++) {
      const x = current.x + delta.x / steps;
      const y = current.y + delta.y / steps;
      if (allowed({ x, y })) current = { x, y };
      else if (allowed({ x, y: current.y })) current.x = x;
      else if (allowed({ x: current.x, y })) current.y = y;
      else break;
    }
    return current;
  }

  function start(preferredRoom: string | null): Point | null {
    const drawn = plan.rooms.filter((room) => room.visible && room.polygon.length >= 3);
    const enclosed = detectRooms(walls).sort((a, b) => b.area - a.area);
    const preferred = drawn.find((room) => room.id === preferredRoom);
    const rooms = [
      ...(preferred ? [preferred] : []),
      ...enclosed,
      ...drawn.filter((room) => room !== preferred).sort((a, b) => b.area - a.area),
    ];

    function choose(area: Rect, polygon?: Point[]): Point | null {
      const center = polygon ? polygonCentroid(polygon) : { x: area.x + area.width / 2, y: area.y + area.height / 2 };
      const fits = (point: Point) => allowed(point) && (!polygon || pointInPolygon(point, polygon));
      if (fits(center)) return center;
      let best: Point | null = null;
      let distance = Infinity;
      const divisions = 14;
      for (let i = 0; i < divisions; i++) {
        for (let j = 0; j < divisions; j++) {
          const point = { x: area.x + area.width * (i + 0.5) / divisions, y: area.y + area.height * (j + 0.5) / divisions };
          const score = Math.hypot(point.x - center.x, point.y - center.y);
          if (score < distance && fits(point)) {
            best = point;
            distance = score;
          }
        }
      }
      return best;
    }

    for (const room of rooms) {
      const point = choose(polygonBounds(room.polygon), room.polygon);
      if (point) return point;
    }
    return choose(bounds);
  }

  return { allowed, move, start, canReach };
}

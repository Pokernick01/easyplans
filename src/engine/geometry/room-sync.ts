import type { Point } from '@/types/geometry';
import type { AnyElement, Room, Wall } from '@/types/elements';
import type { AreaBasis } from '@/types/project';
import { pointInPolygon, polygonArea, polygonBounds, polygonCentroid, polygonPerimeter } from '@/engine/math/polygon';
import { detectRooms } from './room-detection';
import type { DetectedRoom } from './room-detection';
import { measureInterior } from './wall-outline';

export interface RoomOutline {
  wallIds: string[];
  polygon: Point[];
  area: number;
  perimeter: number;
}

/** A point that is certain to be inside the polygon, central when possible. */
export function interiorPoint(polygon: Point[]): Point {
  const centroid = polygonCentroid(polygon);
  if (pointInPolygon(centroid, polygon)) return centroid;

  // Concave shape: take the middle of the widest horizontal run through it.
  const bounds = polygonBounds(polygon);
  let best = centroid;
  let bestWidth = 0;
  for (let i = 1; i < 12; i++) {
    const y = bounds.y + (bounds.height * i) / 12;
    const crossings: number[] = [];
    polygon.forEach((a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      if (a.y > y !== b.y > y) crossings.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    });
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const width = crossings[k + 1] - crossings[k];
      if (width > bestWidth) {
        bestWidth = width;
        best = { x: (crossings[k] + crossings[k + 1]) / 2, y };
      }
    }
  }
  return best;
}

export function wallsOf(elements: Record<string, AnyElement>): Wall[] {
  return Object.values(elements).filter((el): el is Wall => el.type === 'wall');
}

function measure(room: DetectedRoom, all: DetectedRoom[], walls: Wall[], basis: AreaBasis): RoomOutline {
  const { wallIds, polygon } = room;
  if (basis === 'centerline') {
    return { wallIds, polygon, area: polygonArea(polygon), perimeter: polygonPerimeter(polygon) };
  }
  const islands = all
    .filter((other) => other !== room && other.area < room.area && pointInPolygon(interiorPoint(other.polygon), polygon))
    .map((other) => other.polygon);
  return { wallIds, polygon, ...measureInterior(polygon, walls, islands) };
}

/** Every enclosed room on a floor, measured with the project's area rule. */
export function findRoomOutlines(walls: Wall[], basis: AreaBasis): RoomOutline[] {
  const detected = detectRooms(walls);
  return detected.map((room) => measure(room, detected, walls, basis));
}

/** The enclosed room around a point, or null when the walls do not close. */
export function findRoomAt(point: Point, walls: Wall[], basis: AreaBasis): RoomOutline | null {
  const detected = detectRooms(walls);
  const room = detected.find((item) => pointInPolygon(point, item.polygon));
  return room ? measure(room, detected, walls, basis) : null;
}

/** How well a detected outline matches an existing room; 0 means unrelated. */
function matchScore(room: Room, outline: DetectedRoom, center: Point): number {
  const shared = outline.wallIds.filter((id) => room.wallIds.includes(id)).length;
  const total = new Set([...outline.wallIds, ...room.wallIds]).size;
  const overlap = total ? shared / total : 0;
  return (pointInPolygon(center, outline.polygon) ? 1 : 0) + (overlap >= 0.5 ? overlap : 0);
}

const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9;

function sameOutline(room: Room, next: RoomOutline): boolean {
  return near(room.area, next.area) && near(room.perimeter, next.perimeter) &&
    room.polygon.length === next.polygon.length &&
    room.polygon.every((point, i) => near(point.x, next.polygon[i].x) && near(point.y, next.polygon[i].y)) &&
    room.wallIds.length === next.wallIds.length &&
    room.wallIds.every((id, i) => id === next.wallIds[i]);
}

/**
 * Re-fit rooms to the walls around them after the walls change. A room whose
 * walls no longer close keeps its last outline, so nothing disappears while a
 * wall is being replaced.
 */
export function syncRooms(elements: Record<string, AnyElement>, basis: AreaBasis): Record<string, AnyElement> {
  const rooms = Object.values(elements).filter((el): el is Room => el.type === 'room' && el.polygon.length >= 3);
  if (!rooms.length) return elements;

  const walls = wallsOf(elements);
  const detected = detectRooms(walls);
  if (!detected.length) return elements;

  const pairs = rooms.flatMap((room) => {
    const center = interiorPoint(room.polygon);
    return detected.map((outline) => ({ room, outline, score: matchScore(room, outline, center) }));
  }).filter((pair) => pair.score > 0).sort((a, b) => b.score - a.score);

  const next = { ...elements };
  const usedRooms = new Set<string>();
  const usedOutlines = new Set<DetectedRoom>();
  let changed = false;
  for (const { room, outline } of pairs) {
    if (usedRooms.has(room.id) || usedOutlines.has(outline)) continue;
    usedRooms.add(room.id);
    usedOutlines.add(outline);
    const fitted = measure(outline, detected, walls, basis);
    if (sameOutline(room, fitted)) continue;
    next[room.id] = { ...room, ...fitted };
    changed = true;
  }
  return changed ? next : elements;
}

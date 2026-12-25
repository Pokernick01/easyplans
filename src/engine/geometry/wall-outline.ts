import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Polygon, Ring } from 'polygon-clipping';
import type { Point } from '@/types/geometry';
import type { Door, Wall, WallFillPattern, Window } from '@/types/elements';
import * as vec from '@/engine/math/vector';
import { lineIntersection, segmentLength } from '@/engine/math/line';
import { wallToPolygon } from './wall-thickness';

/** Wall ends closer than this share a corner (meters). */
const JOINT_TOLERANCE = 0.03;
/** Longest corner point, as a multiple of the thicker wall's half thickness. */
const MITER_LIMIT = 4;

type WallShape = Pick<Wall, 'id' | 'start' | 'end' | 'thickness'>;

export interface WallStyleGroup {
  color: string;
  fillColor: string;
  fillPattern: WallFillPattern;
  /** Merged outline of every wall in this style, with door and window gaps cut out. */
  shape: MultiPolygon;
}

// Rounding keeps polygon-clipping from tripping over near-identical vertices.
const round = (value: number) => Math.round(value * 1e6) / 1e6;

export function toRing(points: Point[]): Ring {
  return points.map(({ x, y }) => [round(x), round(y)] as [number, number]);
}

export function fromRing(ring: Ring): Point[] {
  const points = ring.map(([x, y]) => ({ x, y }));
  const last = points[points.length - 1];
  if (points.length > 1 && last.x === points[0].x && last.y === points[0].y) points.pop();
  return points;
}

interface Arm {
  wall: number;
  /** Unit vector pointing away from the corner. */
  direction: Point;
  /** Exact end of this wall at the corner. */
  end: Point;
  half: number;
}

/**
 * Fill the notch left on the outside of a corner. Two wall rectangles that share
 * a centerline endpoint overlap on the inside of the bend and leave a gap on the
 * outside; this returns the missing piece.
 */
function cornerPatch(corner: Point, a: Arm, b: Arm): Point[] | null {
  // `a` and `b` are neighbors by angle, so the gap lies on a's left and b's right.
  const edgeA = vec.add(a.end, vec.scale(vec.perpendicular(a.direction), a.half));
  const edgeB = vec.sub(b.end, vec.scale(vec.perpendicular(b.direction), b.half));
  const miter = lineIntersection(
    { start: edgeA, end: vec.add(edgeA, a.direction) },
    { start: edgeB, end: vec.add(edgeB, b.direction) },
  );
  if (!miter) return null;
  if (vec.distance(miter, corner) > MITER_LIMIT * Math.max(a.half, b.half)) return [corner, edgeA, edgeB];
  return [corner, edgeA, miter, edgeB];
}

/** Corner pieces for every joint, keyed by the index of the wall that should own them. */
export function cornerPatches(walls: WallShape[]): Map<number, Point[][]> {
  const corners: Array<{ at: Point; arms: Arm[] }> = [];

  walls.forEach((wall, index) => {
    if (segmentLength(wall) < 1e-6) return;
    for (const [end, other] of [[wall.start, wall.end], [wall.end, wall.start]]) {
      let corner = corners.find((item) => vec.distance(item.at, end) <= JOINT_TOLERANCE);
      if (!corner) corners.push(corner = { at: end, arms: [] });
      corner.arms.push({
        wall: index,
        direction: vec.normalize(vec.sub(other, end)),
        end,
        half: wall.thickness / 2,
      });
    }
  });

  const patches = new Map<number, Point[][]>();
  for (const { at, arms } of corners) {
    if (arms.length < 2) continue;
    arms.sort((a, b) => vec.angle(a.direction) - vec.angle(b.direction));
    arms.forEach((arm, i) => {
      const next = arms[(i + 1) % arms.length];
      const patch = cornerPatch(at, arm, next);
      if (!patch) return;
      const owner = arm.half >= next.half ? arm.wall : next.wall;
      patches.set(owner, [...(patches.get(owner) ?? []), patch]);
    });
  }
  return patches;
}

function union(polygons: Polygon[]): MultiPolygon {
  if (!polygons.length) return [];
  try {
    return polygonClipping.union(polygons[0], ...polygons.slice(1));
  } catch (error) {
    // Degenerate input: draw the pieces separately rather than losing the walls.
    console.warn('Could not merge wall outlines:', error);
    return polygons;
  }
}

function subtract(shape: MultiPolygon, cuts: Polygon[]): MultiPolygon {
  if (!shape.length || !cuts.length) return shape;
  try {
    return polygonClipping.difference(shape, ...cuts);
  } catch (error) {
    console.warn('Could not subtract from the outline:', error);
    return shape;
  }
}

/** Rectangle a door or window removes from its wall. */
export function openingRect(wall: WallShape, opening: Pick<Door | Window, 'position' | 'width'>, extra = 0): Point[] {
  const center = vec.lerp(wall.start, wall.end, opening.position);
  const along = vec.scale(vec.normalize(vec.sub(wall.end, wall.start)), opening.width / 2);
  return wallToPolygon({
    start: vec.sub(center, along),
    end: vec.add(center, along),
    thickness: wall.thickness + extra * 2,
  });
}

/** World position of a point given along a wall and across it (`local.y`, meters). */
export function inWallFrame(wall: Pick<Wall, 'start' | 'end'>, position: number, local: Point): Point {
  const direction = vec.normalize(vec.sub(wall.end, wall.start));
  return vec.add(
    vec.lerp(wall.start, wall.end, position),
    vec.add(vec.scale(direction, local.x), vec.scale(vec.perpendicular(direction), local.y)),
  );
}

/** Merge walls into clean outlines, one per wall style, thickest style last. */
export function buildWallOutlines(walls: Wall[], openings: Array<Door | Window>): WallStyleGroup[] {
  const patches = cornerPatches(walls);
  const byId = new Map(walls.map((wall) => [wall.id, wall]));
  const cuts = openings.flatMap((opening): Polygon[] => {
    const wall = byId.get(opening.wallId);
    return wall && opening.visible ? [[toRing(openingRect(wall, opening, 0.005))]] : [];
  });

  const groups = new Map<string, { wall: Wall; thickness: number; polygons: Polygon[] }>();
  walls.forEach((wall, index) => {
    if (segmentLength(wall) < 1e-6) return;
    const key = [wall.color, wall.fillColor, wall.fillPattern].join('|');
    let group = groups.get(key);
    if (!group) groups.set(key, group = { wall, thickness: 0, polygons: [] });
    group.thickness = Math.max(group.thickness, wall.thickness);
    group.polygons.push([toRing(wallToPolygon(wall))]);
    patches.get(index)?.forEach((patch) => group.polygons.push([toRing(patch)]));
  });

  return [...groups.values()]
    .sort((a, b) => a.thickness - b.thickness)
    .map(({ wall, polygons }) => ({
      color: wall.color,
      fillColor: wall.fillColor,
      fillPattern: wall.fillPattern,
      shape: subtract(union(polygons), cuts),
    }));
}

/** Merging outlines is slow, so each caller keeps the last result. */
export function rememberOutlines() {
  let last: { inputs: Array<Wall | Door | Window>; groups: WallStyleGroup[] } | null = null;
  return (walls: Wall[], openings: Array<Door | Window>): WallStyleGroup[] => {
    const inputs = [...walls, ...openings];
    if (!last || last.inputs.length !== inputs.length || last.inputs.some((item, i) => item !== inputs[i])) {
      last = { inputs, groups: buildWallOutlines(walls, openings) };
    }
    return last.groups;
  };
}

export interface InteriorMetrics {
  /** Usable area between the wall faces, in square meters. */
  area: number;
  /** Length of the interior wall faces, in meters. */
  perimeter: number;
}

/** Area and perimeter of a room measured to the inside faces of its walls. */
export function measureInterior(outline: Point[], walls: WallShape[], islands: Point[][] = []): InteriorMetrics {
  const patches = cornerPatches(walls);
  const cuts = walls.flatMap((wall, index): Polygon[] => segmentLength(wall) < 1e-6 ? [] : [
    [toRing(wallToPolygon(wall))],
    ...(patches.get(index) ?? []).map((patch): Polygon => [toRing(patch)]),
  ]);
  cuts.push(...islands.map((island): Polygon => [toRing(island)]));

  let area = 0;
  let perimeter = 0;
  for (const [outer, ...holes] of subtract([[toRing(outline)]], cuts)) {
    area += ringArea(outer) - holes.reduce((sum, hole) => sum + ringArea(hole), 0);
    perimeter += ringLength(outer);
  }
  return { area, perimeter };
}

function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) / 2;
}

function ringLength(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    sum += Math.hypot(bx - ax, by - ay);
  }
  return sum;
}

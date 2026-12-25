import type { Wall } from '@/types/elements';
import type { Line, Point } from '@/types/geometry';
import type { Elements } from '@/engine/geometry/floor-edits';
import * as vec from '@/engine/math/vector';
import { lineIntersection, nearestPointOnSegment, segmentIntersection } from '@/engine/math/line';
import { wallToPolygon } from '@/engine/geometry/wall-thickness';
import { boxCorners, getElementBox, toBoxSpace } from '@/engine/geometry/element-geometry';
import type { OrientedBox } from '@/engine/geometry/element-geometry';
import { fromRing, openingRect, rememberOutlines } from '@/engine/geometry/wall-outline';
import { roundTo } from './grid';

export type SnapKind =
  | 'endpoint' | 'midpoint' | 'intersection' | 'center' | 'corner'
  | 'wall' | 'perpendicular' | 'guide' | 'angle' | 'grid' | 'none';

export interface SnapHit {
  point: Point;
  kind: SnapKind;
  /** Alignment lines to show while this snap holds. */
  guides: Line[];
}

export interface SnapSettings {
  elements: Elements;
  pixelsPerMeter: number;
  /** Distance between grid snap points, in meters. */
  step: number;
  enabled: boolean;
  /** Start of the line being drawn, for angle and length snapping. */
  origin?: Point;
  /** Only allow horizontal and vertical lines from the origin. */
  ortho?: boolean;
  /** Elements being moved, which must not snap to themselves. */
  exclude?: ReadonlySet<string>;
  /** Catch the corners of walls and objects. Walls join along their middle, so they leave them out. */
  corners?: boolean;
}

interface PointTarget {
  point: Point;
  kind: SnapKind;
}

/** Snap reach in screen pixels. */
const POINT_REACH = 11;
const LINE_REACH = 8;
const GUIDE_REACH = 6;

/** Real corners beat inferred points when both are close. */
const POINT_BIAS: Partial<Record<SnapKind, number>> = {
  endpoint: 1, intersection: 1, midpoint: 1.2, corner: 1.3, center: 1.4,
};

// Trigonometry leaves noise like 6e-17; a micrometer is plenty.
const tidy = (value: number) => Math.round(value * 1e6) / 1e6 + 0;
const tidyPoint = ({ x, y }: Point): Point => ({ x: tidy(x), y: tidy(y) });

interface Targets {
  points: PointTarget[];
  walls: Line[];
}

const wallOutlines = rememberOutlines();
let cached: { elements: Elements; exclude: ReadonlySet<string> | undefined; targets: Targets } | null = null;

function collectTargets(elements: Elements, exclude?: ReadonlySet<string>): Targets {
  if (cached && cached.elements === elements && cached.exclude === exclude) return cached.targets;
  const points: PointTarget[] = [];
  const walls: Wall[] = [];
  const add = (kind: SnapKind, ...list: Point[]) => list.forEach((point) => points.push({ point, kind }));

  for (const el of Object.values(elements)) {
    if (!el.visible || exclude?.has(el.id)) continue;
    switch (el.type) {
      case 'wall':
        add('endpoint', el.start, el.end);
        add('midpoint', vec.midpoint(el.start, el.end));
        walls.push(el);
        break;
      case 'archline':
      case 'dimension':
        add('endpoint', el.start, el.end);
        if (el.type === 'archline') add('midpoint', vec.midpoint(el.start, el.end));
        break;
      case 'door':
      case 'window': {
        const wall = elements[el.wallId];
        if (wall?.type !== 'wall' || exclude?.has(wall.id)) break;
        const [a, b, c, d] = openingRect(wall, el);
        add('endpoint', vec.midpoint(a, d), vec.midpoint(b, c));
        break;
      }
      case 'shape':
      case 'stair':
      case 'furniture': {
        const box = getElementBox(el)!;
        add('corner', ...boxCorners(box));
        add('center', box.center);
        break;
      }
    }
  }
  // Corners as they look once the walls are joined, so rooms can be measured from inside.
  for (const { shape } of wallOutlines(walls, [])) for (const polygon of shape) for (const ring of polygon) add('corner', ...fromRing(ring));
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const point = segmentIntersection(walls[i], walls[j]);
      if (point) add('intersection', point);
    }
  }
  const targets = { points, walls };
  cached = { elements, exclude, targets };
  return targets;
}

function nearestTarget(cursor: Point, points: PointTarget[], reach: number): PointTarget | null {
  let best: PointTarget | null = null;
  let bestScore = Infinity;
  for (const target of points) {
    const d = vec.distance(cursor, target.point);
    if (d > reach) continue;
    const score = d * (POINT_BIAS[target.kind] ?? 1);
    if (score < bestScore) {
      best = target;
      bestScore = score;
    }
  }
  return best;
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

/** Smallest difference between two directions, in degrees. */
function angleGap(a: number, b: number): number {
  const gap = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return Math.min(gap, 360 - gap);
}

/**
 * Pick the direction a line from the origin is drawn in. Right angles and 45s
 * attract strongly, 15 degree steps lightly, and walls that meet the origin add
 * their own direction and its perpendicular.
 */
function snapDirection(origin: Point, cursor: Point, walls: Line[], ortho: boolean): number | null {
  const delta = vec.sub(cursor, origin);
  const angle = toDegrees(vec.angle(delta));
  if (ortho) return Math.round(angle / 90) * 90;

  const strong = [Math.round(angle / 45) * 45];
  for (const wall of walls) {
    if (nearestPointOnSegment(origin, wall).distance > 0.01) continue;
    const base = toDegrees(vec.angle(vec.sub(wall.end, wall.start)));
    strong.push(base + Math.round((angle - base) / 90) * 90);
  }
  let best: number | null = null;
  let bestGap = 5;
  for (const candidate of strong) {
    const gap = angleGap(angle, candidate);
    if (gap < bestGap) {
      best = candidate;
      bestGap = gap;
    }
  }
  if (best !== null) return best;
  const light = Math.round(angle / 15) * 15;
  return angleGap(angle, light) < 1.5 ? light : null;
}

/** Closest point that lines up horizontally or vertically with the cursor. */
function alignment(value: number, axis: 'x' | 'y', cursor: Point, points: PointTarget[], reach: number): Point | null {
  let best: Point | null = null;
  let bestScore = Infinity;
  for (const { point, kind } of points) {
    if (kind === 'corner') continue;
    const gap = Math.abs(point[axis] - value);
    if (gap > reach) continue;
    const score = gap * 20 + vec.distance(point, cursor);
    if (score < bestScore) {
      best = point;
      bestScore = score;
    }
  }
  return best;
}

export function snapPoint(cursor: Point, settings: SnapSettings): SnapHit {
  const { elements, pixelsPerMeter, step, enabled, origin, ortho = false, exclude } = settings;
  const { points: all, walls } = collectTargets(elements, exclude);
  const points = settings.corners === false ? all.filter(({ kind }) => kind !== 'corner') : all;
  const drawing = origin && vec.distance(origin, cursor) > 1e-6 ? origin : undefined;

  if (!enabled) {
    if (!drawing || !ortho) return { point: { ...cursor }, kind: 'none', guides: [] };
    const along = snapDirection(drawing, cursor, [], true)!;
    const unit = { x: Math.cos(toRadians(along)), y: Math.sin(toRadians(along)) };
    const point = vec.add(drawing, vec.scale(unit, vec.dot(vec.sub(cursor, drawing), unit)));
    return { point: tidyPoint(point), kind: 'angle', guides: [] };
  }

  const reach = POINT_REACH / pixelsPerMeter;
  const lineReach = LINE_REACH / pixelsPerMeter;
  const guideReach = GUIDE_REACH / pixelsPerMeter;

  const target = nearestTarget(cursor, points, reach);
  if (target && (!ortho || !drawing || Math.abs(target.point.x - drawing.x) < 1e-6 || Math.abs(target.point.y - drawing.y) < 1e-6)) {
    return { point: { ...target.point }, kind: target.kind, guides: [] };
  }

  if (drawing) return snapAlongLine(cursor, drawing, { points, walls, step, ortho, lineReach, guideReach });

  // Free cursor: rest on a wall, line up with something, or fall on the grid.
  let onWall: { point: Point; distance: number; wall: Line } | null = null;
  for (const wall of walls) {
    const hit = nearestPointOnSegment(cursor, wall);
    if (hit.distance <= lineReach && (!onWall || hit.distance < onWall.distance)) onWall = { ...hit, wall };
  }
  if (onWall) {
    const { wall } = onWall;
    const direction = vec.normalize(vec.sub(wall.end, wall.start));
    const length = vec.distance(wall.start, wall.end);
    const along = Math.min(length, Math.max(0, roundTo(vec.dot(vec.sub(onWall.point, wall.start), direction), step)));
    return { point: tidyPoint(vec.add(wall.start, vec.scale(direction, along))), kind: 'wall', guides: [] };
  }

  const alignX = alignment(cursor.x, 'x', cursor, points, guideReach);
  const alignY = alignment(cursor.y, 'y', cursor, points, guideReach);
  const point = tidyPoint({ x: alignX?.x ?? roundTo(cursor.x, step), y: alignY?.y ?? roundTo(cursor.y, step) });
  const guides = [alignX, alignY].flatMap((from) => (from ? [{ start: from, end: point }] : []));
  return { point, kind: guides.length ? 'guide' : 'grid', guides };
}

interface AlongSettings {
  points: PointTarget[];
  walls: Line[];
  step: number;
  ortho: boolean;
  lineReach: number;
  guideReach: number;
}

function snapAlongLine(cursor: Point, origin: Point, settings: AlongSettings): SnapHit {
  const { points, walls, step, ortho, lineReach, guideReach } = settings;
  const direction = snapDirection(origin, cursor, walls, ortho);
  const free = vec.sub(cursor, origin);
  const unit = direction === null
    ? vec.normalize(free)
    : { x: Math.cos(toRadians(direction)), y: Math.sin(toRadians(direction)) };
  const reachAlong = vec.dot(free, unit);
  const at = (distance: number) => tidyPoint(vec.add(origin, vec.scale(unit, distance)));
  const projected = at(reachAlong);
  const kind: SnapKind = direction === null ? 'none' : 'angle';

  if (direction === null) {
    // Off any preferred angle: a wall under the cursor is the likely target.
    for (const wall of walls) {
      if (nearestPointOnSegment(origin, wall).distance < 0.01) continue;
      const foot = nearestPointOnSegment(origin, wall);
      if (vec.distance(foot.point, cursor) <= lineReach * 1.4 && foot.t > 0 && foot.t < 1) {
        return { point: tidyPoint(foot.point), kind: 'perpendicular', guides: [] };
      }
    }
    for (const wall of walls) {
      const hit = nearestPointOnSegment(cursor, wall);
      if (hit.distance <= lineReach) return { point: tidyPoint(hit.point), kind: 'wall', guides: [] };
    }
    return { point: at(roundTo(reachAlong, step)), kind, guides: [] };
  }

  // Stop where the line meets a wall.
  let meet: { point: Point; gap: number } | null = null;
  for (const wall of walls) {
    const point = lineIntersection({ start: origin, end: vec.add(origin, unit) }, wall);
    if (!point || vec.distance(point, origin) < 1e-6 || nearestPointOnSegment(point, wall).distance > 1e-6) continue;
    const gap = Math.abs(vec.dot(vec.sub(point, origin), unit) - reachAlong);
    if (gap <= lineReach && (!meet || gap < meet.gap)) meet = { point, gap };
  }
  if (meet) return { point: tidyPoint(meet.point), kind: 'wall', guides: [] };

  // Stop level with another corner.
  for (const axis of ['x', 'y'] as const) {
    if (Math.abs(unit[axis]) < 0.05) continue;
    const from = alignment(projected[axis], axis, projected, points.filter(({ point }) => vec.distance(point, origin) > 1e-6), guideReach);
    if (!from) continue;
    const distance = (from[axis] - origin[axis]) / unit[axis];
    if (distance <= 0) continue;
    const point = at(distance);
    return { point, kind: 'guide', guides: vec.distance(point, from) > 1e-6 ? [{ start: from, end: point }] : [] };
  }

  return { point: at(roundTo(reachAlong, step)), kind, guides: [] };
}

// ---------------------------------------------------------------------------
// Boxes (furniture, stairs, shapes)
// ---------------------------------------------------------------------------

export interface BoxSnap {
  delta: Point;
  guides: Line[];
}

/** Slide a box so its sides rest against nearby parallel wall faces. */
export function snapBoxToWalls(box: OrientedBox, elements: Elements, reach: number, exclude?: ReadonlySet<string>): BoxSnap | null {
  const best: Record<'x' | 'y', { shift: number; face: Line } | null> = { x: null, y: null };
  for (const wall of Object.values(elements)) {
    if (wall.type !== 'wall' || !wall.visible || exclude?.has(wall.id)) continue;
    const [startLeft, endLeft, endRight, startRight] = wallToPolygon(wall);
    for (const face of [{ start: startLeft, end: endLeft }, { start: startRight, end: endRight }]) {
      const a = toBoxSpace(face.start, box);
      const b = toBoxSpace(face.end, box);
      const vertical = Math.abs(a.x - b.x) < Math.abs(a.y - b.y) * 0.02;
      const horizontal = Math.abs(a.y - b.y) < Math.abs(a.x - b.x) * 0.02;
      if (!vertical && !horizontal) continue;
      const axis = vertical ? 'x' : 'y';
      const other = vertical ? 'y' : 'x';
      const half = (vertical ? box.width : box.height) / 2;
      const span = (vertical ? box.height : box.width) / 2;
      if (Math.max(a[other], b[other]) < -span || Math.min(a[other], b[other]) > span) continue;
      const position = (a[axis] + b[axis]) / 2;
      const shift = position > 0 ? position - half : position + half;
      const current = best[axis];
      if (Math.abs(shift) <= reach && (!current || Math.abs(shift) < Math.abs(current.shift))) best[axis] = { shift, face };
    }
  }
  if (!best.x && !best.y) return null;
  const local = { x: best.x?.shift ?? 0, y: best.y?.shift ?? 0 };
  return {
    delta: vec.rotate(local, toRadians(box.rotation)),
    guides: [best.x, best.y].flatMap((hit) => (hit ? [hit.face] : [])),
  };
}

/** Line a moving rectangle up with the edges and centers of the others. */
export function alignRect(
  rect: { x: number; y: number; width: number; height: number },
  others: Array<{ x: number; y: number; width: number; height: number }>,
  reach: number,
): BoxSnap | null {
  const delta = { x: 0, y: 0 };
  const guides: Line[] = [];
  let found = false;
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'width' : 'height';
    const cross = axis === 'x' ? 'y' : 'x';
    const crossSize = axis === 'x' ? 'height' : 'width';
    let best: { shift: number; at: number; other: (typeof others)[number] } | null = null;
    for (const other of others) {
      for (const [mine, theirs] of [[0, 0], [0.5, 0.5], [1, 1], [0, 1], [1, 0]]) {
        const at = other[axis] + other[size] * theirs;
        const shift = at - (rect[axis] + rect[size] * mine);
        if (Math.abs(shift) <= reach && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, at, other };
      }
    }
    if (!best) continue;
    found = true;
    delta[axis] = best.shift;
    const from = Math.min(rect[cross], best.other[cross]);
    const to = Math.max(rect[cross] + rect[crossSize], best.other[cross] + best.other[crossSize]);
    guides.push(axis === 'x'
      ? { start: { x: best.at, y: from }, end: { x: best.at, y: to } }
      : { start: { x: from, y: best.at }, end: { x: to, y: best.at } });
  }
  return found ? { delta, guides } : null;
}

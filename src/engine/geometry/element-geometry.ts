import type { Point, Rect } from '@/types/geometry';
import type { AnyElement, DimensionLine, Door, Stair, TextLabel, Wall, Window } from '@/types/elements';
import type { Elements, Patches } from './floor-edits';
import * as vec from '@/engine/math/vector';
import { pointToSegmentDistance, segmentIntersection } from '@/engine/math/line';
import { pointInPolygon, polygonBounds, polygonCentroid } from '@/engine/math/polygon';
import { wallToPolygon } from './wall-thickness';
import { openingRect } from './wall-outline';

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function rotateAbout(point: Point, center: Point, degrees: number): Point {
  return vec.add(center, vec.rotate(vec.sub(point, center), toRadians(degrees)));
}

/** A rectangle with its own center, size and rotation in degrees. */
export interface OrientedBox {
  center: Point;
  width: number;
  height: number;
  rotation: number;
}

export function boxCorners({ center, width, height, rotation }: OrientedBox): Point[] {
  const x = width / 2;
  const y = height / 2;
  return [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }]
    .map((corner) => vec.add(center, vec.rotate(corner, toRadians(rotation))));
}

/** World point expressed in the box's own axes, measured from its center. */
export function toBoxSpace(point: Point, box: OrientedBox): Point {
  return vec.rotate(vec.sub(point, box.center), -toRadians(box.rotation));
}

function stairBox(stair: Stair): OrientedBox {
  // A stair is anchored at its corner, unlike every other rotatable element.
  const half = { x: stair.width / 2, y: stair.length / 2 };
  return {
    center: vec.add(stair.position, vec.rotate(half, toRadians(stair.rotation))),
    width: stair.width,
    height: stair.length,
    rotation: stair.rotation,
  };
}

let measureContext: CanvasRenderingContext2D | null | undefined;

/** Size of a text label in meters. */
export function measureText(label: TextLabel): { width: number; height: number } {
  const size = label.fontSize * 0.01;
  const lines = label.text.split('\n');
  if (measureContext === undefined) {
    measureContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  let width: number;
  if (measureContext) {
    measureContext.font = `100px ${label.fontFamily}`;
    width = Math.max(...lines.map((line) => measureContext!.measureText(line).width)) * (size / 100);
  } else {
    width = Math.max(...lines.map((line) => line.length)) * size * 0.55;
  }
  return { width: Math.max(width, size * 0.5), height: size * 1.25 * lines.length };
}

/** The oriented box of elements that have one. */
export function getElementBox(el: AnyElement): OrientedBox | null {
  switch (el.type) {
    case 'furniture':
      return { center: el.position, width: el.width * el.scale, height: el.depth * el.scale, rotation: el.rotation };
    case 'shape':
      return { center: el.position, width: el.width, height: el.height, rotation: el.rotation };
    case 'stair':
      return stairBox(el);
    case 'text': {
      // Text is anchored at its top left corner.
      const size = measureText(el);
      const rotation = el.rotation ?? 0;
      const half = { x: size.width / 2, y: size.height / 2 };
      return { center: vec.add(el.position, vec.rotate(half, toRadians(rotation))), ...size, rotation };
    }
    default:
      return null;
  }
}

/** Ends of the visible dimension line, offset from the measured points. */
export function dimensionLine(dim: DimensionLine): { start: Point; end: Point } {
  const offset = vec.scale(vec.normalize(vec.perpendicular(vec.sub(dim.end, dim.start))), dim.offset);
  return { start: vec.add(dim.start, offset), end: vec.add(dim.end, offset) };
}

export function openingCenter(opening: Door | Window, elements: Elements): Point | null {
  const wall = elements[opening.wallId];
  return wall?.type === 'wall' ? vec.lerp(wall.start, wall.end, opening.position) : null;
}

/** Outline of an element in world space. Lines return their two ends. */
export function getElementOutline(el: AnyElement, elements: Elements): Point[] {
  switch (el.type) {
    case 'wall':
      return wallToPolygon(el);
    case 'door':
    case 'window': {
      const wall = elements[el.wallId];
      return wall?.type === 'wall' ? openingRect(wall, el) : [];
    }
    case 'room':
      return el.polygon;
    case 'archline':
      return [el.start, el.end];
    case 'dimension': {
      const line = dimensionLine(el);
      return [line.start, line.end];
    }
    default: {
      const box = getElementBox(el);
      return box ? boxCorners(box) : [];
    }
  }
}

export function getElementBounds(el: AnyElement, elements: Elements): Rect | null {
  const outline = getElementOutline(el, elements);
  if (!outline.length) return null;
  return polygonBounds(el.type === 'dimension' ? [...outline, el.start, el.end] : outline);
}

export function unionRects(rects: Array<Rect | null>): Rect | null {
  const list = rects.filter((rect): rect is Rect => rect !== null);
  if (!list.length) return null;
  const x = Math.min(...list.map((rect) => rect.x));
  const y = Math.min(...list.map((rect) => rect.y));
  return {
    x,
    y,
    width: Math.max(...list.map((rect) => rect.x + rect.width)) - x,
    height: Math.max(...list.map((rect) => rect.y + rect.height)) - y,
  };
}

export function getBounds(list: AnyElement[], elements: Elements): Rect | null {
  return unionRects(list.map((el) => getElementBounds(el, elements)));
}

export function getElementCenter(el: AnyElement, elements: Elements): Point | null {
  if (el.type === 'room') return polygonCentroid(el.polygon);
  const bounds = getElementBounds(el, elements);
  return bounds && { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

// ---------------------------------------------------------------------------
// Picking
// ---------------------------------------------------------------------------

/** Openings sit on walls, furniture sits on rooms: smaller things win the click. */
const PICK_ORDER: Record<AnyElement['type'], number> = {
  door: 0, window: 0, text: 1, dimension: 2, furniture: 3, stair: 4, archline: 5, wall: 6, shape: 7, room: 8,
};

export function hitTest(el: AnyElement, point: Point, tolerance: number, elements: Elements): boolean {
  switch (el.type) {
    case 'wall':
      return pointToSegmentDistance(point, el) <= el.thickness / 2 + tolerance;
    case 'door':
    case 'window': {
      const wall = elements[el.wallId];
      const center = openingCenter(el, elements);
      if (!center || wall?.type !== 'wall') return false;
      const along = vec.scale(vec.normalize(vec.sub(wall.end, wall.start)), el.width / 2);
      const line = { start: vec.sub(center, along), end: vec.add(center, along) };
      return pointToSegmentDistance(point, line) <= wall.thickness / 2 + tolerance;
    }
    case 'archline':
      return pointToSegmentDistance(point, el) <= tolerance;
    case 'dimension':
      return pointToSegmentDistance(point, dimensionLine(el)) <= tolerance;
    case 'room':
      return pointInPolygon(point, el.polygon);
    default: {
      const box = getElementBox(el);
      if (!box) return false;
      const local = toBoxSpace(point, box);
      const x = box.width / 2 + tolerance;
      const y = box.height / 2 + tolerance;
      if (Math.abs(local.x) > x || Math.abs(local.y) > y) return false;
      if (el.type !== 'shape') return true;
      if (el.shapeKind === 'circle') return (local.x / x) ** 2 + (local.y / y) ** 2 <= 1;
      // Triangle: apex at the top center, base along the bottom.
      if (el.shapeKind === 'triangle') return Math.abs(local.x) <= (x * (local.y + y)) / (2 * y);
      return true;
    }
  }
}

/** Everything under a point, best candidate first. */
export function pickElements(elements: Elements, point: Point, tolerance: number): AnyElement[] {
  return Object.values(elements)
    .map((el, index) => ({ el, index }))
    .filter(({ el }) => el.visible && hitTest(el, point, tolerance, elements))
    .sort((a, b) => PICK_ORDER[a.el.type] - PICK_ORDER[b.el.type] || b.index - a.index)
    .map(({ el }) => el);
}

/** Selection rectangle test: fully inside, or merely touching when `crossing`. */
export function inRect(el: AnyElement, rect: Rect, crossing: boolean, elements: Elements): boolean {
  const outline = getElementOutline(el, elements);
  if (!outline.length) return false;
  const inside = (point: Point) =>
    point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
  if (outline.every(inside)) return true;
  if (!crossing) return false;
  if (outline.some(inside)) return true;

  const corners = [
    { x: rect.x, y: rect.y }, { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height }, { x: rect.x, y: rect.y + rect.height },
  ];
  const touches = outline.some((start, i) => corners.some((corner, k) =>
    segmentIntersection({ start, end: outline[(i + 1) % outline.length] }, { start: corner, end: corners[(k + 1) % 4] })));
  // A room swallowing the whole rectangle is background, not a target.
  return touches || (el.type !== 'room' && outline.length > 2 && corners.every((corner) => pointInPolygon(corner, outline)));
}

// ---------------------------------------------------------------------------
// Rotating and mirroring
// ---------------------------------------------------------------------------

const normalizeAngle = (degrees: number) => Math.round((((degrees % 360) + 360) % 360) * 1000) / 1000;

/** Patches that turn elements around a shared center. */
export function rotateElements(list: AnyElement[], center: Point, degrees: number): Patches {
  const patches: Patches = {};
  const turn = (point: Point) => rotateAbout(point, center, degrees);
  for (const el of list) {
    if (el.locked) continue;
    switch (el.type) {
      case 'wall':
      case 'archline':
      case 'dimension':
        patches[el.id] = { start: turn(el.start), end: turn(el.end) };
        break;
      case 'furniture':
      case 'shape':
      case 'stair':
      case 'text':
        patches[el.id] = { position: turn(el.position), rotation: normalizeAngle((el.rotation ?? 0) + degrees) };
        break;
      case 'room':
        patches[el.id] = { polygon: el.polygon.map(turn) };
        break;
    }
  }
  return patches;
}

/** Patches that mirror elements across a vertical ('x') or horizontal ('y') line through a center. */
export function mirrorElements(list: AnyElement[], center: Point, axis: 'x' | 'y', elements: Elements): Patches {
  const patches: Patches = {};
  const chosen = new Set(list.map((el) => el.id));
  const flip = (point: Point): Point => axis === 'x'
    ? { x: 2 * center.x - point.x, y: point.y }
    : { x: point.x, y: 2 * center.y - point.y };
  // Mirroring across the horizontal line is the vertical mirror plus half a turn.
  const turned = (rotation: number) => normalizeAngle(axis === 'x' ? -rotation : 180 - rotation);

  for (const el of list) {
    if (el.locked) continue;
    switch (el.type) {
      case 'wall':
      case 'archline':
        patches[el.id] = { start: flip(el.start), end: flip(el.end) };
        break;
      case 'dimension':
        patches[el.id] = { start: flip(el.start), end: flip(el.end), offset: -el.offset };
        break;
      case 'furniture':
        patches[el.id] = { position: flip(el.position), rotation: turned(el.rotation), flipped: !el.flipped };
        break;
      case 'shape':
        patches[el.id] = { position: flip(el.position), rotation: turned(el.rotation) };
        break;
      case 'stair': {
        const box = stairBox(el);
        const rotation = turned(el.rotation);
        const corner = vec.rotate({ x: -el.width / 2, y: -el.length / 2 }, toRadians(rotation));
        patches[el.id] = { position: vec.add(flip(box.center), corner), rotation, flipH: !el.flipH };
        break;
      }
      case 'text':
        // Text keeps reading left to right.
        patches[el.id] = { position: flip(el.position) };
        break;
      case 'room':
        patches[el.id] = { polygon: el.polygon.map(flip) };
        break;
    }
  }

  // Doors live in their wall's frame, so mirroring the wall swaps their side.
  for (const el of Object.values(elements)) {
    if (el.type !== 'door' || el.locked) continue;
    const wall = elements[el.wallId] as Wall | undefined;
    if (wall && chosen.has(el.wallId) && !wall.locked) patches[el.id] = { flipSide: !el.flipSide };
  }
  return patches;
}

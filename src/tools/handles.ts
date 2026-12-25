import type { Point } from '@/types/geometry';
import type { AnyElement } from '@/types/elements';
import type { Elements, Patches } from '@/engine/geometry/floor-edits';
import { moveWallEnd } from '@/engine/geometry/floor-edits';
import {
  boxCorners, dimensionLine, getElementBox, rotateAbout, rotateElements, toBoxSpace,
} from '@/engine/geometry/element-geometry';
import type { OrientedBox } from '@/engine/geometry/element-geometry';
import { inWallFrame } from '@/engine/geometry/wall-outline';
import { openingGaps } from '@/engine/geometry/opening-placement';
import { segmentLength } from '@/engine/math/line';
import * as vec from '@/engine/math/vector';

export type HandleKind =
  | 'start' | 'end' | 'offset' | 'rotate' | 'jamb-start' | 'jamb-end'
  | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface Handle {
  kind: HandleKind;
  point: Point;
  /** Screen direction the handle moves in, in degrees, for the cursor. */
  angle?: number;
}

const ROTATE_DISTANCE = 26;
const MIN_SIZE = 0.05;
const MIN_OPENING = 0.3;

const DIRECTIONS: Record<'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw', Point> = {
  n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 },
  ne: { x: 1, y: -1 }, nw: { x: -1, y: -1 }, se: { x: 1, y: 1 }, sw: { x: -1, y: 1 },
};
type Side = keyof typeof DIRECTIONS;
const isSide = (kind: HandleKind): kind is Side => kind in DIRECTIONS;

const at = (box: OrientedBox, x: number, y: number): Point =>
  rotateAbout({ x: box.center.x + x, y: box.center.y + y }, box.center, box.rotation);

/** Grips shown on a selected element. */
export function getHandles(el: AnyElement, elements: Elements, pixelsPerMeter: number): Handle[] {
  if (el.locked || !el.visible) return [];
  switch (el.type) {
    case 'wall':
    case 'archline':
      return [{ kind: 'start', point: el.start }, { kind: 'end', point: el.end }];
    case 'dimension': {
      const line = dimensionLine(el);
      return [
        { kind: 'start', point: el.start },
        { kind: 'end', point: el.end },
        { kind: 'offset', point: vec.midpoint(line.start, line.end), angle: angleOf(vec.perpendicular(vec.sub(el.end, el.start))) },
      ];
    }
    case 'door':
    case 'window': {
      const wall = elements[el.wallId];
      if (wall?.type !== 'wall') return [];
      const angle = angleOf(vec.sub(wall.end, wall.start));
      return [
        { kind: 'jamb-start', point: inWallFrame(wall, el.position, { x: -el.width / 2, y: 0 }), angle },
        { kind: 'jamb-end', point: inWallFrame(wall, el.position, { x: el.width / 2, y: 0 }), angle },
      ];
    }
    case 'furniture':
    case 'shape':
    case 'stair':
    case 'text': {
      const box = getElementBox(el)!;
      const x = box.width / 2;
      const y = box.height / 2;
      // Edge grips crowd small objects, so they appear once there is room.
      const roomy = (size: number) => size * pixelsPerMeter > 36;
      const sides: Side[] = el.type === 'text'
        ? ['se']
        : ['nw', 'ne', 'se', 'sw', ...(roomy(box.width) ? ['n', 's'] as const : []), ...(roomy(box.height) ? ['e', 'w'] as const : [])];
      return [
        ...sides.map((kind): Handle => {
          const direction = DIRECTIONS[kind];
          return {
            kind,
            point: at(box, direction.x * x, direction.y * y),
            angle: angleOf(direction) + box.rotation,
          };
        }),
        { kind: 'rotate', point: at(box, 0, -y - ROTATE_DISTANCE / pixelsPerMeter) },
      ];
    }
    default:
      return [];
  }
}

function angleOf(direction: Point): number {
  return (vec.angle(direction) * 180) / Math.PI;
}

/** CSS cursor for a grip that moves along `angle` degrees on screen. */
export function handleCursor(handle: Handle): string {
  if (handle.kind === 'rotate') return 'grab';
  if (handle.angle === undefined) return 'move';
  const cursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  return cursors[((Math.round(handle.angle / 45) % 4) + 4) % 4];
}

export function findHandle(handles: Handle[], point: Point, reach: number): Handle | null {
  let best: Handle | null = null;
  let bestDistance = reach;
  for (const handle of handles) {
    const d = vec.distance(handle.point, point);
    if (d <= bestDistance) {
      best = handle;
      bestDistance = d;
    }
  }
  return best;
}

export interface HandleDrag {
  /** Snapped cursor position. */
  point: Point;
  /** Keep the proportions (Shift). */
  uniform: boolean;
  /** Resize around the center (Alt). */
  centered: boolean;
  /** Rotation step in degrees; 0 turns freely. */
  angleStep: number;
}

/** Changes that follow from dragging a grip of `el` to a new position. */
export function dragHandle(el: AnyElement, kind: HandleKind, drag: HandleDrag, elements: Elements): Patches {
  const { point } = drag;
  switch (el.type) {
    case 'wall':
      return kind === 'start' || kind === 'end' ? moveWallEnd(elements, el.id, kind, point) : {};
    case 'archline':
      return { [el.id]: kind === 'start' ? { start: point } : { end: point } };
    case 'dimension': {
      if (kind !== 'offset') return { [el.id]: kind === 'start' ? { start: point } : { end: point } };
      const side = vec.normalize(vec.perpendicular(vec.sub(el.end, el.start)));
      return { [el.id]: { offset: vec.dot(vec.sub(point, el.start), side) } };
    }
    case 'door':
    case 'window': {
      const wall = elements[el.wallId];
      if (wall?.type !== 'wall') return {};
      const length = segmentLength(wall);
      const along = vec.dot(vec.sub(point, wall.start), vec.normalize(vec.sub(wall.end, wall.start)));
      const gaps = openingGaps(wall, el, elements);
      const left = el.position * length - el.width / 2;
      const right = left + el.width;
      const from = kind === 'jamb-start' ? Math.min(right - MIN_OPENING, Math.max(left - gaps.start, along)) : left;
      const to = kind === 'jamb-end' ? Math.max(left + MIN_OPENING, Math.min(right + gaps.end, along)) : right;
      return { [el.id]: { width: to - from, position: (from + to) / 2 / length } };
    }
    case 'furniture':
    case 'shape':
    case 'stair':
    case 'text': {
      const box = getElementBox(el)!;
      if (kind === 'rotate') {
        const pointer = angleOf(vec.sub(point, box.center)) + 90;
        const target = drag.angleStep ? Math.round(pointer / drag.angleStep) * drag.angleStep : pointer;
        return rotateElements([el], box.center, target - box.rotation);
      }
      return isSide(kind) ? resizeBox(el, box, kind, drag) : {};
    }
    default:
      return {};
  }
}

function resizeBox(el: AnyElement, box: OrientedBox, side: Side, drag: HandleDrag): Patches {
  const direction = DIRECTIONS[side];
  const local = toBoxSpace(drag.point, box);
  const reach = drag.centered ? 2 : 1;
  const grown = (axis: 'x' | 'y', size: number) => direction[axis] === 0
    ? size
    : Math.max(MIN_SIZE, reach === 2 ? local[axis] * direction[axis] * 2 : local[axis] * direction[axis] + size / 2);
  let width = grown('x', box.width);
  let height = grown('y', box.height);

  if (el.type === 'text') {
    // Text keeps its shape; dragging the corner changes the letter size.
    const factor = Math.max(height / box.height, width / box.width);
    return { [el.id]: { fontSize: Math.min(400, Math.max(4, Math.round(el.fontSize * factor))) } };
  }
  if (drag.uniform) {
    const factor = direction.x && direction.y
      ? Math.max(width / box.width, height / box.height)
      : direction.x ? width / box.width : height / box.height;
    width = box.width * factor;
    height = box.height * factor;
  }

  const shift = drag.centered ? { x: 0, y: 0 } : {
    x: (direction.x * (width - box.width)) / 2,
    y: (direction.y * (height - box.height)) / 2,
  };
  const center = at(box, shift.x, shift.y);
  switch (el.type) {
    case 'furniture':
      return { [el.id]: { position: center, width: width / el.scale, depth: height / el.scale } };
    case 'shape':
      return { [el.id]: { position: center, width, height } };
    case 'stair': {
      const [corner] = boxCorners({ center, width, height, rotation: box.rotation });
      return { [el.id]: { position: corner, width, length: height } };
    }
    default:
      return {};
  }
}

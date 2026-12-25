import type { Point } from '@/types/geometry';
import type { AnyElement, Door, Wall, Window } from '@/types/elements';
import type { AreaBasis } from '@/types/project';
import * as vec from '@/engine/math/vector';
import { nearestPointOnSegment, segmentLength } from '@/engine/math/line';
import { syncRooms } from './room-sync';

export type Elements = Record<string, AnyElement>;
export type Patches = Record<string, Partial<AnyElement>>;

const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

export function isOpening(el: AnyElement | undefined): el is Door | Window {
  return el?.type === 'door' || el?.type === 'window';
}

/** Keep an opening inside its wall; a wall shorter than the opening centers it. */
export function clampOpening(position: number, width: number, wallLength: number): number {
  if (wallLength <= width) return 0.5;
  const margin = width / 2 / wallLength;
  return Math.min(1 - margin, Math.max(margin, position));
}

/** Hold an opening at the same distance from the end of the wall that stayed put. */
function carryOpening(opening: Door | Window, before: Wall, after: Wall): Door | Window {
  const oldLength = segmentLength(before);
  const newLength = segmentLength(after);
  if (oldLength < 1e-9 || newLength < 1e-9) return opening;
  let position = opening.position;
  if (Math.abs(oldLength - newLength) > 1e-9) {
    if (samePoint(before.start, after.start)) position = (opening.position * oldLength) / newLength;
    else if (samePoint(before.end, after.end)) position = 1 - ((1 - opening.position) * oldLength) / newLength;
  }
  position = clampOpening(position, opening.width, newLength);
  return Math.abs(position - opening.position) < 1e-9 ? opening : { ...opening, position };
}

/**
 * Restore the links between elements after an edit: openings leave with their
 * wall, hold their place when a wall is stretched, and rooms follow the walls
 * around them.
 */
export function reconcile(before: Elements, after: Elements, basis: AreaBasis): Elements {
  if (before === after) return after;

  const changedWalls = new Map<string, Wall | null>();
  let linksChanged = false;
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[id];
    const b = after[id];
    if (a === b) continue;
    if ((a ?? b).type === 'wall') {
      const wall = b as Wall | undefined;
      const old = a as Wall | undefined;
      if (!wall) linksChanged = true;
      if (!wall || !old || !samePoint(old.start, wall.start) || !samePoint(old.end, wall.end) || old.thickness !== wall.thickness) {
        changedWalls.set(id, wall ?? null);
      }
    } else if (isOpening(a) || isOpening(b)) {
      if (!a || !b || (a as Door).wallId !== (b as Door).wallId) linksChanged = true;
    }
  }
  if (!changedWalls.size && !linksChanged) return after;

  const next = { ...after };
  for (const el of Object.values(after)) {
    if (!isOpening(el)) continue;
    const wall = next[el.wallId];
    if (wall?.type !== 'wall') {
      // Its wall was just deleted. Openings that arrived without one are left alone.
      if (changedWalls.has(el.wallId)) delete next[el.id];
      continue;
    }
    const old = before[el.wallId];
    if (changedWalls.has(el.wallId) && old?.type === 'wall') next[el.id] = carryOpening(el, old, wall);
  }

  if (linksChanged) {
    const byWall = new Map<string, string[]>();
    for (const el of Object.values(next)) {
      if (isOpening(el)) byWall.set(el.wallId, [...(byWall.get(el.wallId) ?? []), el.id]);
    }
    for (const el of Object.values(next)) {
      if (el.type !== 'wall') continue;
      const openings = byWall.get(el.id) ?? [];
      const current = el.openings ?? [];
      if (openings.length !== current.length || openings.some((id) => !current.includes(id))) {
        next[el.id] = { ...el, openings };
      }
    }
  }

  return changedWalls.size ? syncRooms(next, basis) : next;
}

/** True when a wall end rests on the body or the end of another wall. */
function restsOn(point: Point, wall: Wall): boolean {
  return nearestPointOnSegment(point, wall).distance <= wall.thickness / 2 + 0.01;
}

/**
 * Patches that move elements by a distance. Walls that touch a moved wall are
 * stretched to stay connected, dimensions keep measuring the same corners, and
 * openings slide along their wall.
 */
export function moveElements(elements: Elements, ids: string[], delta: Point): Patches {
  const patches: Patches = {};
  const moving = new Set(ids.filter((id) => elements[id] && !elements[id].locked));
  const movedWalls: Wall[] = [];

  for (const id of moving) {
    const el = elements[id];
    switch (el.type) {
      case 'wall':
        movedWalls.push(el);
        patches[id] = { start: vec.add(el.start, delta), end: vec.add(el.end, delta) };
        break;
      case 'dimension':
      case 'archline':
        patches[id] = { start: vec.add(el.start, delta), end: vec.add(el.end, delta) };
        break;
      case 'furniture':
      case 'text':
      case 'stair':
      case 'shape':
        patches[id] = { position: vec.add(el.position, delta) };
        break;
      case 'room':
        // Rooms follow their walls; only loose ones are moved by hand.
        if (!el.wallIds.some((wallId) => elements[wallId])) {
          patches[id] = { polygon: el.polygon.map((point) => vec.add(point, delta)) };
        }
        break;
      case 'door':
      case 'window': {
        const wall = elements[el.wallId];
        if (wall?.type !== 'wall' || moving.has(el.wallId)) break;
        const length = segmentLength(wall);
        if (length < 1e-9) break;
        const along = vec.dot(delta, vec.normalize(vec.sub(wall.end, wall.start)));
        patches[id] = { position: clampOpening(el.position + along / length, el.width, length) };
        break;
      }
    }
  }

  if (movedWalls.length) {
    for (const el of Object.values(elements)) {
      if (el.type !== 'wall' || moving.has(el.id) || el.locked) continue;
      const start = movedWalls.some((wall) => restsOn(el.start, wall));
      const end = movedWalls.some((wall) => restsOn(el.end, wall));
      if (!start && !end) continue;
      patches[el.id] = {
        ...(start && { start: vec.add(el.start, delta) }),
        ...(end && { end: vec.add(el.end, delta) }),
      };
    }

    const corners = Object.entries(patches).flatMap(([id, patch]) => {
      const el = elements[id];
      if (el.type !== 'wall') return [];
      const wall = patch as Partial<Wall>;
      return [...(wall.start ? [el.start] : []), ...(wall.end ? [el.end] : [])];
    });
    const follows = (point: Point) => corners.some((corner) => vec.distance(corner, point) < 0.02);
    for (const el of Object.values(elements)) {
      if (el.type !== 'dimension' || moving.has(el.id) || el.locked) continue;
      const start = follows(el.start);
      const end = follows(el.end);
      if (!start && !end) continue;
      patches[el.id] = {
        ...(start && { start: vec.add(el.start, delta) }),
        ...(end && { end: vec.add(el.end, delta) }),
      };
    }
  }
  return patches;
}

/**
 * Patches that drag one end of a wall. Other wall ends sitting on that corner
 * come along, and so do dimensions measured from it.
 */
export function moveWallEnd(elements: Elements, wallId: string, which: 'start' | 'end', to: Point): Patches {
  const wall = elements[wallId];
  if (wall?.type !== 'wall') return {};
  const from = wall[which];
  const patches: Patches = { [wallId]: { [which]: to } };
  for (const el of Object.values(elements)) {
    if (el.id === wallId || el.locked || (el.type !== 'wall' && el.type !== 'dimension')) continue;
    const start = vec.distance(el.start, from) < 0.02;
    const end = vec.distance(el.end, from) < 0.02;
    if (start || end) patches[el.id] = { ...(start && { start: to }), ...(end && { end: to }) };
  }
  return patches;
}

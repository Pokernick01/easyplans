import type { AnyElement, DimensionLine, Door, FurnitureItem, Room, Stair, Wall, Window } from '@/types/elements';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';

/** Small builders for tests. */

const base = { floorIndex: 0, locked: false, visible: true };

export function wall(id: string, x1: number, y1: number, x2: number, y2: number, change: Partial<Wall> = {}): Wall {
  return {
    ...base, id, type: 'wall', start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.2, height: 2.8, openings: [],
    color: '#808080', fillColor: '#d3d3d3', fillPattern: 'solid', ...change,
  };
}
export function door(id: string, wallId: string, position: number, width = 0.9, change: Partial<Door> = {}): Door {
  return {
    ...base, id, type: 'door', wallId, position, width, height: 2.1, swing: 'left', flipSide: false, hinge: 'start', openAngle: 90,
    doorStyle: 'single', ...change,
  };
}
export function windowOn(id: string, wallId: string, position: number, width = 1.2): Window {
  return { ...base, id, type: 'window', wallId, position, width, height: 1.2, sillHeight: 0.9, windowStyle: 'sliding' };
}
export function furniture(id: string, x: number, y: number, change: Partial<FurnitureItem> = {}): FurnitureItem {
  return {
    ...base, id, type: 'furniture', stampId: 'sofa-3seat', position: { x, y }, rotation: 0, scale: 1, width: 2.2, depth: 0.8, ...change,
  };
}
export function dimension(id: string, x1: number, y1: number, x2: number, y2: number, offset = 0.5): DimensionLine {
  return { ...base, id, type: 'dimension', start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, offset } as DimensionLine;
}
export function stair(id: string, x: number, y: number, change: Partial<Stair> = {}): Stair {
  return {
    ...base, id, type: 'stair', position: { x, y }, rotation: 0, width: 1, length: 3, direction: 'up', stairStyle: 'l-shaped',
    treads: 12, riserHeight: 0.18, landingDepth: 1, flipH: false, flipV: false, ...change,
  };
}

export const byId = (list: AnyElement[]): Record<string, AnyElement> => Object.fromEntries(list.map((el) => [el.id, el]));

/** A closed box of four walls: top, right, bottom, left. */
export function box(width: number, height: number, thickness = 0.2): Wall[] {
  return [
    wall('top', 0, 0, width, 0, { thickness }), wall('right', width, 0, width, height, { thickness }),
    wall('bottom', width, height, 0, height, { thickness }), wall('left', 0, height, 0, 0, { thickness }),
  ];
}

/** Start from a blank project with an empty history, and put these elements on its floor. */
export function openPlan(list: AnyElement[] = []): void {
  useProjectStore.getState().newProject();
  if (list.length) useProjectStore.getState().insertElements(0, list);
  useProjectStore.temporal.getState().clear();
  useUIStore.setState({ selectedIds: [], snapEnabled: true, orthoMode: false, language: 'en', toasts: [] } as never);
}
export const elements = (floor = 0) => useProjectStore.getState().project.floors[floor].elements;
export const get = <T extends AnyElement = AnyElement>(id: string, floor = 0) => elements(floor)[id] as T;
export const all = <T extends AnyElement>(type: T['type'], floor = 0) => Object.values(elements(floor)).filter((el) => el.type === type) as T[];
export const rooms = () => all<Room>('room');

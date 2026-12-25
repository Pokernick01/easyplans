import type { AnyElement, Door, DoorStyle, FurnitureItem, Wall, Window, WindowStyle } from '@/types/elements';
import type { Point } from '@/types/geometry';
import { generateId } from '@/utils/id';
import { getStampById } from './index';

const shared = { floorIndex: 0, locked: false, visible: true };

function wall(x1: number, y1: number, x2: number, y2: number, thickness: number): Wall {
  return {
    ...shared, id: generateId(), type: 'wall', start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, height: 2.8,
    openings: [], color: '#808080', fillColor: '#d3d3d3', fillPattern: 'solid',
  };
}

/** Where a point falls along a wall, from 0 to 1. */
function along(host: Wall, at: Point): number {
  const dx = host.end.x - host.start.x;
  const dy = host.end.y - host.start.y;
  return ((at.x - host.start.x) * dx + (at.y - host.start.y) * dy) / (dx * dx + dy * dy);
}

/** A two-bedroom house of 10 by 8 meters. Room names go to the enclosed areas around `at`. */
export function samplePlan(): { elements: AnyElement[]; rooms: Array<{ name: string; at: Point; color: string }> } {
  const outside = 0.2;
  const inside = 0.12;
  const top = wall(-5, -4, 5, -4, outside);
  const right = wall(5, -4, 5, 4, outside);
  const bottom = wall(5, 4, -5, 4, outside);
  const left = wall(-5, 4, -5, -4, outside);
  const spine = wall(-5, -0.55, 5, -0.55, inside);
  const kitchen = wall(-1.9, -4, -1.9, -0.55, inside);
  const bath = wall(-0.1, -4, -0.1, -0.55, inside);
  const hall = wall(1.5, 0.6, 5, 0.6, inside);
  const bedroom = wall(1.5, 0.6, 1.5, 4, inside);
  const walls = [top, right, bottom, left, spine, kitchen, bath, hall, bedroom];
  const openings: Array<Door | Window> = [];

  function door(host: Wall, x: number, y: number, width: number, change: Partial<Door> = {}, doorStyle: DoorStyle = 'single'): void {
    openings.push({
      ...shared, id: generateId(), type: 'door', wallId: host.id, position: along(host, { x, y }), width, height: 2.1,
      swing: 'left', flipSide: false, hinge: 'start', openAngle: 90, doorStyle, ...change,
    });
  }
  function window(host: Wall, x: number, y: number, width: number, windowStyle: WindowStyle, height = 1.2, sillHeight = 0.9): void {
    openings.push({
      ...shared, id: generateId(), type: 'window', wallId: host.id, position: along(host, { x, y }), width, height, sillHeight, windowStyle,
    });
  }
  const furniture: FurnitureItem[] = [];
  function place(stampId: string, x: number, y: number, rotation = 0): void {
    const stamp = getStampById(stampId);
    if (!stamp) return;
    furniture.push({
      ...shared, id: generateId(), type: 'furniture', stampId, position: { x, y }, rotation, scale: 1, width: stamp.width, depth: stamp.depth,
    });
  }

  door(bottom, 0.3, 4, 1, { flipSide: true });
  door(spine, -3.4, -0.55, 1.6, {}, 'sliding');
  door(spine, -1.45, -0.55, 0.7);
  door(spine, 2.2, -0.55, 0.8);
  door(hall, 2.2, 0.6, 0.8, { swing: 'right' });
  window(top, -3.5, -4, 1.2, 'sliding', 1, 1.1);
  window(top, -1, -4, 0.6, 'awning', 0.5, 1.6);
  window(top, 2.6, -4, 1.8, 'sliding');
  window(right, 5, 2.3, 1.5, 'sliding');
  window(left, -5, 1.7, 1.8, 'sliding', 1.6, 0.5);
  window(bottom, -2.6, 4, 1.6, 'sliding');

  place('fridge', -4.52, -3.52);
  place('counter', -3.62, -3.58);
  place('kitchen-sink', -2.7, -3.6);
  place('stove-4burner', -2.28, -2.9, 90);
  place('dining-table', -3.55, -1.75);
  place('toilet', -0.5, -3.55);
  place('sink', -1.5, -3.68);
  place('shower', -0.64, -1.2);
  place('bed-double', 3.2, -2.88);
  place('wardrobe', 0.98, -3.58);
  place('bed-double', 3.85, 2.3, 90);
  place('sofa-3seat', -2.7, 3.38, 180);
  place('coffee-table', -2.7, 2.3);
  place('tv-stand', -2.7, -0.22);

  for (const host of walls) host.openings = openings.filter((opening) => opening.wallId === host.id).map((opening) => opening.id);
  return {
    elements: [...walls, ...openings, ...furniture],
    rooms: [
      { name: 'sample.living', at: { x: -2, y: 1.2 }, color: 'rgba(135,206,235,0.3)' },
      { name: 'sample.kitchen', at: { x: -3.5, y: -2.6 }, color: 'rgba(255,228,181,0.3)' },
      { name: 'sample.bath', at: { x: -1, y: -2.2 }, color: 'rgba(173,216,230,0.3)' },
      { name: 'sample.main', at: { x: 2, y: -2 }, color: 'rgba(255,182,193,0.3)' },
      { name: 'sample.second', at: { x: 3, y: 2 }, color: 'rgba(144,238,144,0.3)' },
    ],
  };
}

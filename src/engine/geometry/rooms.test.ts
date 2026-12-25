import { describe, expect, it } from 'vitest';
import { box, byId, wall } from '@/test/plan';
import type { Room } from '@/types/elements';
import { detectRooms } from './room-detection';
import { findRoomAt, findRoomOutlines, interiorPoint, syncRooms } from './room-sync';
import { reconcile } from './floor-edits';
import { labelSpot } from './label-spot';

const areas = (walls: Parameters<typeof detectRooms>[0]) => detectRooms(walls).map((room) => Number(room.area.toFixed(3)));

describe('room detection', () => {
  it('finds a single closed room', () => {
    expect(areas(box(5, 4))).toEqual([20]);
  });

  it('splits rooms at a wall that ends in the middle of another one', () => {
    expect(areas([...box(6, 4), wall('mid', 2, 0, 2, 4)])).toEqual([8, 16]);
  });

  it('gives every room of a house its own outline, not the outline of the house', () => {
    const house = [...box(10, 8), wall('spine', 0, 3, 10, 3), wall('a', 3, 0, 3, 3), wall('b', 6, 3, 6, 8)];
    expect(areas(house)).toEqual([9, 20, 21, 30]);
  });

  it('finds rooms where walls cross', () => {
    expect(areas([...box(4, 4), wall('v', 2, 0, 2, 4), wall('h', 0, 2, 4, 2)])).toEqual([4, 4, 4, 4]);
  });

  it('is not affected by the direction walls were drawn in', () => {
    const turned = box(5, 4).map((w, i) => (i % 2 ? { ...w, start: w.end, end: w.start } : w));
    expect(areas(turned)).toEqual([20]);
  });

  it('ignores walls that lead nowhere and open outlines', () => {
    expect(areas([...box(5, 4), wall('stub', 2, 0, 2, 2)])).toEqual([20]);
    expect(areas(box(5, 4).slice(0, 3))).toEqual([]);
  });

  it('measures separate buildings on their own', () => {
    const second = box(2, 2).map((w) => ({ ...w, id: `${w.id}2`, start: { x: w.start.x + 20, y: w.start.y }, end: { x: w.end.x + 20, y: w.end.y } }));
    expect(areas([...box(5, 4), ...second])).toEqual([4, 20]);
  });
});

describe('room measurements', () => {
  it('measures to the wall faces or to the centerlines', () => {
    const walls = box(5, 4);
    expect(findRoomAt({ x: 1, y: 1 }, walls, 'centerline')).toMatchObject({ area: 20, perimeter: 18 });
    const net = findRoomAt({ x: 1, y: 1 }, walls, 'net')!;
    expect(net.area).toBeCloseTo(4.8 * 3.8, 5);
    expect(net.perimeter).toBeCloseTo(2 * (4.8 + 3.8), 5);
  });

  it('leaves out a room that stands inside another one', () => {
    const inner = box(1, 1).map((w) => ({ ...w, id: `in-${w.id}`, start: { x: w.start.x + 2, y: w.start.y + 2 }, end: { x: w.end.x + 2, y: w.end.y + 2 } }));
    const outlines = findRoomOutlines([...box(6, 6), ...inner], 'net');
    expect(outlines[1].area).toBeCloseTo(5.8 * 5.8 - 1.2 * 1.2, 4);
  });

  it('returns nothing outside of the walls', () => {
    expect(findRoomAt({ x: 9, y: 9 }, box(5, 4), 'net')).toBeNull();
  });

  it('puts the label of an L-shaped room inside it', () => {
    const point = interiorPoint([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 10 }, { x: 0, y: 10 }]);
    expect(point.x < 1 || point.y < 1).toBe(true);
  });
});

describe('room labels', () => {
  const room = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }];
  const size = { width: 1, height: 0.4 };

  it('stay in the middle of an empty room', () => {
    expect(labelSpot(room, size, [])).toEqual({ x: 2.5, y: 2 });
  });

  it('move off the furniture, but never out of the room', () => {
    const bed = { x: 1.5, y: 1, width: 2, height: 2 };
    const spot = labelSpot(room, size, [bed]);
    const clear = spot.x + 0.5 <= 1.5 || spot.x - 0.5 >= 3.5 || spot.y + 0.2 <= 1 || spot.y - 0.2 >= 3;
    expect(clear).toBe(true);
    expect(spot.x).toBeGreaterThanOrEqual(0.5);
    expect(spot.y).toBeGreaterThanOrEqual(0.2);
    expect(labelSpot(room, size, [{ x: -1, y: -1, width: 9, height: 9 }])).toEqual({ x: 2.5, y: 2 });
  });

  it('take the least covered place when nothing is free', () => {
    const left = { x: 0, y: 0, width: 4.7, height: 4 };
    const spot = labelSpot(room, size, [left]);
    expect(spot.x).toBeGreaterThan(4);
    expect(spot.x).toBeLessThanOrEqual(4.5);
  });
});

describe('rooms that follow their walls', () => {
  const room = (id: string, x: number, walls: ReturnType<typeof box>): Room => ({
    id, type: 'room', floorIndex: 0, locked: false, visible: true, label: id, color: '#fff', fillPattern: 'solid',
    ...findRoomAt({ x, y: 1 }, walls, 'centerline')!,
  } as Room);

  it('refits the rooms on both sides of a partition when it moves', () => {
    const walls = [...box(6, 4), wall('mid', 2, 0, 2, 4)];
    const before = byId([...walls, room('left-room', 1, walls), room('right-room', 5, walls)]);
    const moved = { ...before, mid: { ...before.mid, start: { x: 3, y: 0 }, end: { x: 3, y: 4 } } as typeof before.mid };
    const after = reconcile(before, moved, 'centerline');
    expect((after['left-room'] as Room).area).toBeCloseTo(12);
    expect((after['right-room'] as Room).area).toBeCloseTo(12);
    expect((after['left-room'] as Room).label).toBe('left-room');
  });

  it('keeps the last outline while the walls are open', () => {
    const walls = box(5, 4);
    const before = byId([...walls, room('r', 1, walls)]);
    const { top: _top, ...open } = before;
    expect(syncRooms(open, 'centerline').r).toBe(before.r);
  });
});

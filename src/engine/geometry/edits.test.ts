import { describe, expect, it } from 'vitest';
import { box, byId, dimension, door, furniture, stair, wall, windowOn } from '@/test/plan';
import type { AnyElement, Door, Stair, Wall } from '@/types/elements';
import { getElementOutline, getBounds, hitTest, inRect, mirrorElements, pickElements, rotateElements } from './element-geometry';
import { clampOpening, moveElements, moveWallEnd, reconcile } from './floor-edits';
import { findOpeningSpot, openingGaps, slideOpening } from './opening-placement';
import { exteriorDimensions } from './auto-dimension';
import { placeAgainstWall, turnAlongWall } from './furniture-placement';
import { buildWallOutlines } from './wall-outline';
import { doorSweep, drawDoor } from '@/renderer/view-renderers/plan-symbols';
import { VectorContext } from '@/engine/export/vector-context';

const apply = (elements: Record<string, AnyElement>, patches: Record<string, Partial<AnyElement>>) =>
  Object.fromEntries(Object.entries(elements).map(([id, el]) => [id, { ...el, ...patches[id] } as AnyElement]));

describe('moving walls', () => {
  it('stretches the walls that touch the one that moved', () => {
    const elements = byId([...box(5, 4), wall('mid', 2, 0, 2, 4)]);
    const patches = moveElements(elements, ['top'], { x: 0, y: -1 });
    expect(patches.top).toEqual({ start: { x: 0, y: -1 }, end: { x: 5, y: -1 } });
    expect(patches.right).toEqual({ start: { x: 5, y: -1 } });
    expect(patches.left).toEqual({ end: { x: 0, y: -1 } });
    expect(patches.mid).toEqual({ start: { x: 2, y: -1 } });
    expect(patches.bottom).toBeUndefined();
  });

  it('leaves locked elements where they are', () => {
    const elements = byId([wall('a', 0, 0, 4, 0, { locked: true }), furniture('f', 1, 1, { locked: true })]);
    expect(moveElements(elements, ['a', 'f'], { x: 1, y: 0 })).toEqual({});
  });

  it('keeps dimensions on the corners they measure', () => {
    const elements = byId([...box(5, 4), dimension('d', 0, 0, 5, 0)]);
    expect(moveElements(elements, ['right'], { x: 1, y: 0 }).d).toEqual({ end: { x: 6, y: 0 } });
  });

  it('drags a corner with every wall that shares it', () => {
    const patches = moveWallEnd(byId(box(5, 4)), 'top', 'end', { x: 6, y: -1 });
    expect(patches).toEqual({ top: { end: { x: 6, y: -1 } }, right: { start: { x: 6, y: -1 } } });
  });
});

describe('openings', () => {
  it('leave with their wall', () => {
    const before = byId([...box(5, 4), door('d', 'top', 0.5), windowOn('w', 'left', 0.5)]);
    const { top: _top, ...rest } = before;
    const after = reconcile(before, rest, 'net');
    expect(after.d).toBeUndefined();
    expect(after.w).toBeDefined();
  });

  it('hold their distance to the end that stayed when a wall is stretched', () => {
    const before = byId([wall('a', 0, 0, 4, 0), door('d', 'a', 0.25)]);
    const after = reconcile(before, { ...before, a: { ...before.a, end: { x: 8, y: 0 } } as Wall }, 'net');
    expect((after.d as Door).position * 8).toBeCloseTo(1);
  });

  it('stay inside their wall', () => {
    expect(clampOpening(0, 1, 4)).toBe(0.125);
    expect(clampOpening(1, 1, 4)).toBe(0.875);
    expect(clampOpening(0.9, 2, 1)).toBe(0.5);
  });

  it('do not overlap each other', () => {
    const host = wall('a', 0, 0, 5, 0);
    const elements = byId([host, door('d', 'a', 0.5, 1)]);
    const position = slideOpening(host, { width: 1 }, 2.6, elements, null)! * 5;
    expect(Math.abs(position - 2.5)).toBeGreaterThanOrEqual(1 - 1e-6);
    expect(slideOpening(host, { width: 6 }, 2, elements, null)).toBeNull();
  });

  it('are measured from the visible corners', () => {
    const elements = byId([...box(5, 4), door('d', 'top', 0.5, 1)]);
    expect(openingGaps(elements.top as Wall, elements.d as Door, elements)).toEqual({ start: expect.closeTo(1.9), end: expect.closeTo(1.9) });
  });

  it('are placed on the wall near the cursor, and tell which side it is on', () => {
    const elements = byId(box(5, 4));
    expect(findOpeningSpot({ x: 2, y: 0.2 }, { width: 0.9 }, elements, 0.3, null)).toMatchObject({ wallId: 'top', side: 1 });
    expect(findOpeningSpot({ x: 2, y: -0.2 }, { width: 0.9 }, elements, 0.3, null)).toMatchObject({ wallId: 'top', side: -1 });
    expect(findOpeningSpot({ x: 2.5, y: 2 }, { width: 0.9 }, elements, 0.3, null)).toBeNull();
  });
});

describe('rotating and mirroring', () => {
  const outline = (el: AnyElement) => getElementOutline(el, {}).map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`).sort();

  it('returns to the start after four quarter turns', () => {
    let list: AnyElement[] = [stair('s', 1, 2, { rotation: 30 }), furniture('f', 3, 1), wall('w', 0, 0, 2, 1)];
    const first = list.map(outline);
    for (let i = 0; i < 4; i++) {
      const patches = rotateElements(list, { x: 1, y: 1 }, 90);
      list = list.map((el) => ({ ...el, ...patches[el.id] }) as AnyElement);
    }
    expect(list.map(outline)).toEqual(first);
  });

  it.each(['x', 'y'] as const)('mirrors stairs and furniture onto their reflection across %s', (axis) => {
    const list: AnyElement[] = [stair('s', 1, 2, { rotation: 25 }), furniture('f', 3, 1, { rotation: 40 })];
    const center = { x: 2, y: 2 };
    const patches = mirrorElements(list, center, axis, byId(list));
    for (const el of list) {
      const expected = getElementOutline(el, {})
        .map(({ x, y }) => (axis === 'x' ? { x: 4 - x, y } : { x, y: 4 - y }))
        .map(({ x, y }) => `${(x || 0).toFixed(3)},${(y || 0).toFixed(3)}`).sort();
      expect(outline({ ...el, ...patches[el.id] } as AnyElement)).toEqual(expected);
    }
  });

  it('undoes itself when mirrored twice', () => {
    const start = byId([stair('s', 1, 2, { rotation: 25 }), furniture('f', 3, 1, { rotation: 40 }), wall('w', 0, 0, 3, 0), door('d', 'w', 0.4)]);
    const chosen = [start.s, start.f, start.w];
    const once = apply(start, mirrorElements(chosen, { x: 2, y: 2 }, 'y', start));
    const twice = apply(once, mirrorElements([once.s, once.f, once.w], { x: 2, y: 2 }, 'y', once));
    expect((once.d as Door).flipSide).toBe(true);
    expect((twice.s as Stair).position.x).toBeCloseTo(1);
    expect((twice.s as Stair).position.y).toBeCloseTo(2);
    expect(twice.s).toMatchObject({ rotation: 25, flipH: false });
    expect(twice.d).toEqual(start.d);
  });
});

describe('picking', () => {
  it('follows the rotation of furniture', () => {
    const sofa = furniture('f', 0, 0, { rotation: 90 });
    expect(hitTest(sofa, { x: 0, y: 1 }, 0, {})).toBe(true);
    expect(hitTest(sofa, { x: 1, y: 0 }, 0, {})).toBe(false);
  });

  it('skips hidden elements and prefers openings to their wall', () => {
    const elements = byId([wall('w', 0, 0, 5, 0), door('d', 'w', 0.5), furniture('f', 2.5, 0, { visible: false })]);
    expect(pickElements(elements, { x: 2.5, y: 0 }, 0.02).map((el) => el.id)).toEqual(['d', 'w']);
  });

  it('selects by touch only when dragging leftward', () => {
    const elements = byId([wall('w', 0, 0, 5, 0)]);
    const rect = { x: 1, y: -1, width: 1, height: 2 };
    expect(inRect(elements.w, rect, false, elements)).toBe(false);
    expect(inRect(elements.w, rect, true, elements)).toBe(true);
  });

  it('includes wall thickness in the bounds', () => {
    const elements = byId(box(5, 4));
    const bounds = getBounds(Object.values(elements), elements)!;
    expect(bounds.y).toBeCloseTo(-0.1);
    expect(bounds.height).toBeCloseTo(4.2);
  });
});

describe('wall outlines', () => {
  it('join at corners without gaps', () => {
    const [group] = buildWallOutlines(box(5, 4), []);
    expect(group.shape).toHaveLength(1);
    const xs = group.shape[0][0].map(([x]) => x);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(-0.1), expect.closeTo(5.1)]);
  });

  it('open where doors are', () => {
    const [group] = buildWallOutlines(box(5, 4), [door('d', 'top', 0.5)]);
    expect(group.shape.flat()).toHaveLength(1);
  });
});

describe('automatic dimensions', () => {
  it('give the overall size of the building', () => {
    const rows = exteriorDimensions([...box(5, 4), wall('mid', 2, 0, 2, 4)], [windowOn('w', 'top', 0.7)]);
    const lengths = rows.map(({ start, end }) => Math.hypot(end.x - start.x, end.y - start.y));
    expect(lengths.some((length) => Math.abs(length - 5.2) < 1e-6)).toBe(true);
    expect(lengths.some((length) => Math.abs(length - 4.2) < 1e-6)).toBe(true);
    expect(lengths.some((length) => Math.abs(length - 1.2) < 1e-6)).toBe(true);
    expect(exteriorDimensions([], [])).toEqual([]);
  });
});

describe('furniture placement', () => {
  it('turns the back of a piece to the nearest wall', () => {
    const spot = placeAgainstWall({ x: 2.5, y: 0.5 }, { width: 2, depth: 0.8 }, 0, byId(box(5, 4)), { step: 0, reach: 0.3 })!;
    expect(spot.position.y).toBeCloseTo(0.1 + 0.4);
    expect(placeAgainstWall({ x: 2.5, y: 2 }, { width: 1, depth: 0.5 }, 0, byId(box(5, 4)), { step: 0, reach: 0.3 })).toBeNull();
  });

  it('hangs a curtain along the wall', () => {
    const size = { width: 0.15, depth: 1.5 };
    const spot = placeAgainstWall({ x: 2.5, y: 0.3 }, size, turnAlongWall({ id: 'curtain' }), byId(box(5, 4)), { step: 0, reach: 0.3 })!;
    expect(spot.position.y).toBeCloseTo(0.1 + 0.075);
    expect(spot.rotation % 180).toBeCloseTo(90);
  });
});

describe('door swings', () => {
  it('cover the side that the leaf opens to', () => {
    for (const change of [{}, { flipSide: true }, { swing: 'right' as const }, { hinge: 'end' as const }]) {
      const item = door('d', 'w', 0.5, 0.9, change);
      const vector = new VectorContext();
      drawDoor(vector.canvas2d, item, 0.2, '#000', 0.001);
      const tips = vector.shapes.flatMap((shape) => (shape.kind === 'path' ? shape.path.flatMap((path) => path.segments.map(({ to }) => to)) : []));
      const { x, y, width, height } = doorSweep(item, 0.2);
      const far = tips.reduce((a, b) => (Math.abs(b.y) > Math.abs(a.y) ? b : a));
      expect(far.y).toBeCloseTo(y < 0 ? y : y + height);
      expect(far.x).toBeGreaterThanOrEqual(x - 1e-6);
      expect(far.x).toBeLessThanOrEqual(x + width + 1e-6);
    }
  });
});

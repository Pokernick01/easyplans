import { beforeEach, describe, expect, it } from 'vitest';
import { all, box, door, furniture, get, openPlan, rooms, wall } from '@/test/plan';
import type { DimensionLine, Door, FurnitureItem, Stair, Wall } from '@/types/elements';
import type { ToolType } from '@/types/tools';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { undo } from '@/store/history';
import { commandFor, commands, comboOf, runCommand } from '@/commands/registry';
import { gridSteps } from '@/engine/snapping/grid';
import { snapPoint } from '@/engine/snapping/object-snap';
import { toolManager } from './tool-manager';

const steps = () => useProjectStore.temporal.getState().pastStates.length;
const event = (change: Partial<MouseEvent> = {}) => ({ button: 0, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, detail: 1, ...change }) as MouseEvent;
const keyEvent = (key: string, change: Partial<KeyboardEvent> = {}) => ({ key, code: '', altKey: false, shiftKey: false, ctrlKey: false, metaKey: false, preventDefault() {}, ...change }) as KeyboardEvent;

const screen = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
function move(x: number, y: number, change?: Partial<MouseEvent>) { toolManager.onMouseMove({ x, y }, screen(x, y), event(change)); }
function click(x: number, y: number, change?: Partial<MouseEvent>) {
  move(x, y, change);
  toolManager.onMouseDown({ x, y }, screen(x, y), event(change));
  toolManager.onMouseUp({ x, y }, screen(x, y), event(change));
}
function drag(from: [number, number], to: [number, number], change?: Partial<MouseEvent>) {
  move(...from, change);
  toolManager.onMouseDown({ x: from[0], y: from[1] }, screen(...from), event(change));
  for (let i = 1; i <= 4; i++) move(from[0] + ((to[0] - from[0]) * i) / 4, from[1] + ((to[1] - from[1]) * i) / 4, change);
  toolManager.onMouseUp({ x: to[0], y: to[1] }, screen(...to), event(change));
}
function use(tool: ToolType) {
  useUIStore.getState().setTool(tool);
  toolManager.setActiveTool(tool);
}
const type = (text: string) => [...text].forEach((key) => toolManager.onKeyDown(keyEvent(key)));

beforeEach(() => {
  openPlan();
  toolManager.cancel();
  useUIStore.setState({ zoom: 1, wallMode: 'line' });
  use('select');
});

describe('wall tool', () => {
  it('chains walls and stops when the outline closes', () => {
    use('wall');
    click(0, 0); click(4, 0); click(4, 3); click(0, 3); click(0, 0);
    expect(all<Wall>('wall')).toHaveLength(4);
    expect(toolManager.getPreview()).toBeNull();
    expect(steps()).toBe(4);
  });

  it('takes a typed length and angle', () => {
    use('wall');
    click(0, 0); move(2, 0.05);
    type('3.25');
    toolManager.onKeyDown(keyEvent('Enter'));
    expect(all<Wall>('wall')[0].end).toEqual({ x: 3.25, y: 0 });
    move(4, 1);
    type('2'); toolManager.onKeyDown(keyEvent('Tab')); type('90');
    toolManager.onKeyDown(keyEvent('Enter'));
    expect(all<Wall>('wall')[1].end).toEqual({ x: 3.25, y: -2 });
  });

  it('draws a rectangle in one undo step', () => {
    useUIStore.setState({ wallMode: 'rect' });
    use('wall');
    click(0, 0); click(5, 4);
    expect(all<Wall>('wall')).toHaveLength(4);
    expect(steps()).toBe(1);
    undo();
    expect(all<Wall>('wall')).toHaveLength(0);
  });
});

describe('door and room tools', () => {
  it('place a door on a wall, never in empty space', () => {
    openPlan(box(5, 4));
    use('door');
    click(2.5, 2);
    expect(all<Door>('door')).toHaveLength(0);
    click(2.5, 0.05);
    expect(all<Door>('door')[0]).toMatchObject({ wallId: 'top' });
    expect(get<Wall>('top').openings).toHaveLength(1);
  });

  it('do not stack rooms on the same place', () => {
    openPlan(box(5, 4));
    use('room');
    click(2, 2); click(2, 2);
    expect(rooms()).toHaveLength(1);
  });
});

describe('select tool', () => {
  it('drags furniture in one undo step', () => {
    openPlan([furniture('f', 1, 1)]);
    drag([1, 1], [3, 2]);
    expect(get<FurnitureItem>('f').position).toEqual({ x: 3, y: 2 });
    expect(steps()).toBe(1);
  });

  it('moves a wall with the walls that touch it', () => {
    openPlan(box(5, 4));
    drag([2.5, 0], [2.5, -1]);
    expect(get<Wall>('top').start.y).toBeCloseTo(-1);
    expect(get<Wall>('left').end.y).toBeCloseTo(-1);
  });

  it('puts everything back when a drag is canceled', () => {
    openPlan([furniture('f', 1, 1)]);
    move(1, 1);
    toolManager.onMouseDown({ x: 1, y: 1 }, screen(1, 1), event());
    move(2, 2); move(3, 3);
    toolManager.cancel();
    expect(get<FurnitureItem>('f').position).toEqual({ x: 1, y: 1 });
    expect(steps()).toBe(0);
  });

  it('copies with Alt', () => {
    openPlan([furniture('f', 1, 1)]);
    drag([1, 1], [3, 2], { altKey: true });
    expect(all('furniture')).toHaveLength(2);
    expect(steps()).toBe(1);
  });

  it('selects with a box', () => {
    openPlan([furniture('a', 1, 1), furniture('b', 6, 6)]);
    drag([-1, -1], [3, 3]);
    expect(useUIStore.getState().selectedIds).toEqual(['a']);
  });

  it('slides a door along its wall', () => {
    openPlan([wall('w', 0, 0, 6, 0), door('d', 'w', 0.25)]);
    drag([1.5, 0], [4, 0]);
    expect(get<Door>('d').position * 6).toBeCloseTo(4, 1);
  });
});

describe('other tools', () => {
  it('dimension takes two points and an offset', () => {
    openPlan(box(5, 4));
    use('dimension');
    click(0, 0); click(5, 0); click(2, -1);
    expect(all<DimensionLine>('dimension')).toHaveLength(1);
    expect(all<DimensionLine>('dimension')[0].end.x).toBeCloseTo(5);
  });

  it('measure leaves nothing in the plan', () => {
    use('measure');
    click(0, 0); click(3, 0);
    expect(Object.keys(useProjectStore.getState().project.floors[0].elements)).toHaveLength(0);
  });

  it('eraser takes a stroke back in one step', () => {
    openPlan([wall('a', 0, 0, 3, 0), wall('b', 0, 1, 3, 1), wall('c', 0, 2, 3, 2)]);
    use('eraser');
    drag([1.5, -0.5], [1.5, 2.5]);
    expect(all('wall')).toHaveLength(0);
    expect(steps()).toBe(1);
  });

  it('stairs climb to the next floor', () => {
    use('stair');
    click(2, 2);
    const [stair] = all<Stair>('stair');
    expect(stair.treads * stair.riserHeight).toBeCloseTo(useProjectStore.getState().project.floors[0].height, 1);
  });
});

describe('snapping', () => {
  const settings = { pixelsPerMeter: 100, step: 0.1, enabled: true };
  const elements = Object.fromEntries(box(5, 4).map((el) => [el.id, el]));

  it('prefers corners, then the grid', () => {
    expect(snapPoint({ x: 0.06, y: -0.05 }, { ...settings, elements })).toMatchObject({ kind: 'endpoint', point: { x: 0, y: 0 } });
    expect(snapPoint({ x: 1.93, y: 1.52 }, { ...settings, elements: {} })).toMatchObject({ kind: 'grid', point: { x: 1.9, y: 1.5 } });
  });

  it('catches the corners of a room as they look, but joins walls along their middle', () => {
    const house = { ...elements, mid: wall('mid', 2, 0, 2, 4) };
    const near = { x: 1.88, y: 0.12 };
    const inside = snapPoint(near, { ...settings, elements: house });
    expect(inside.kind).toBe('corner');
    expect(inside.point.x).toBeCloseTo(1.9);
    expect(inside.point.y).toBeCloseTo(0.1);
    expect(snapPoint({ x: 1.96, y: 0.05 }, { ...settings, elements: house, corners: false })).toMatchObject({ kind: 'endpoint', point: { x: 2, y: 0 } });
  });

  it('leaves the cursor alone when it is off', () => {
    expect(snapPoint({ x: 0.0612, y: 0.05 }, { ...settings, enabled: false, elements }).point).toEqual({ x: 0.0612, y: 0.05 });
  });

  it('keeps lines straight in ortho mode', () => {
    const { point } = snapPoint({ x: 3, y: 0.9 }, { ...settings, elements: {}, origin: { x: 0, y: 0 }, ortho: true });
    expect(point.y).toBe(0);
  });

  it('follows the zoom', () => {
    expect(gridSteps(100, 'm', 0)).toEqual({ snap: 0.05, minor: 0.1, major: 0.5 });
    // A house that fills the window can still be drawn to 10 cm.
    expect(gridSteps(50, 'm', 0)).toEqual({ snap: 0.1, minor: 0.5, major: 5 });
    expect(gridSteps(1000, 'm', 0).snap).toBe(0.01);
    expect(gridSteps(100, 'm', 0.25).snap).toBe(0.25);
  });
});

describe('an upper floor', () => {
  beforeEach(() => {
    openPlan([wall('a', 0.13, 0.27, 4.13, 0.27), wall('b', 4.13, 0.27, 4.13, 3.27), door('d', 'a', 0.5)]);
    runCommand('plan.addFloor');
  });

  it('snaps new walls to the floor below, unless it is hidden', () => {
    use('wall');
    click(0.15, 0.25);
    click(2, 0.27);
    expect(all<Wall>('wall', 1)[0].start).toEqual({ x: 0.13, y: 0.27 });

    undo();
    runCommand('view.floorBelow');
    use('wall');
    click(0.15, 0.25);
    click(2, 0.27);
    expect(all<Wall>('wall', 1)[0].start).not.toEqual({ x: 0.13, y: 0.27 });
    runCommand('view.floorBelow');
  });

  it('copies the walls below once, without their doors, as one step', () => {
    const before = steps();
    runCommand('plan.copyWallsBelow');
    runCommand('plan.copyWallsBelow');
    const walls = all<Wall>('wall', 1);
    expect(walls).toHaveLength(2);
    expect(walls.every((copy) => copy.floorIndex === 1 && copy.openings.length === 0 && !['a', 'b'].includes(copy.id))).toBe(true);
    expect(all<Door>('door', 1)).toHaveLength(0);
    expect(steps()).toBe(before + 1);
  });

  it('is not offered on the lowest floor', () => {
    useProjectStore.getState().setActiveFloor(0);
    expect(runCommand('plan.copyWallsBelow')).toBe(false);
  });
});

describe('shortcuts', () => {
  it('work with caps lock, Shift and other keyboard layouts', () => {
    expect(comboOf(keyEvent('W'))).toBe('W');
    expect(comboOf(keyEvent('w'))).toBe('W');
    expect(comboOf(keyEvent('Z', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+Z');
    expect(comboOf(keyEvent('!', { shiftKey: true, code: 'Digit1' }))).toBe('Shift+1');
    expect(comboOf(keyEvent('?', { shiftKey: true, code: 'Slash' }))).toBe('?');
    expect(comboOf(keyEvent('=', { code: 'Equal' }))).toBe('+');
    expect(comboOf(keyEvent(']', { ctrlKey: true, altKey: true, getModifierState: (name: string) => name === 'AltGraph' }))).toBe(']');
  });

  it('are never shared by two commands', () => {
    const keys = commands.filter((command) => !command.listed).flatMap((command) => command.keys ?? []);
    expect(new Set(keys).size).toBe(keys.length);
    expect(commandFor('Ctrl+Z')?.id).toBe('edit.undo');
  });
});

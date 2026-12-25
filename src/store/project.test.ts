import { beforeEach, describe, expect, it } from 'vitest';
import { all, box, door, elements, furniture, get, openPlan, rooms, wall } from '@/test/plan';
import type { Door, FurnitureItem, Room, TextLabel, Wall } from '@/types/elements';
import type { Project } from '@/types/project';
import { copySelection, deleteSelection, duplicateSelection, paste, rotateSelection, alignSelection, selectAll, reorderSelection } from '@/commands/edit';
import { detectAllRooms, dimensionExterior } from '@/commands/plan';
import { openSamplePlan } from '@/commands/sample';
import { asOneChange, beginChange, cancelChange, commitChange, redo, undo } from './history';
import { useProjectStore } from './project-store';
import { useUIStore } from './ui-store';
import { parseProject, toFileName } from './project-file';

const store = () => useProjectStore.getState();
const ui = () => useUIStore.getState();
const steps = () => useProjectStore.temporal.getState().pastStates.length;

beforeEach(() => openPlan());

describe('undo', () => {
  it('takes back a drag in one step', () => {
    openPlan([furniture('f', 0, 0)]);
    const before = elements();
    beginChange();
    for (let i = 1; i <= 5; i++) store().updateElements(0, { f: { position: { x: i, y: 0 } } }, before);
    commitChange();
    expect(steps()).toBe(1);
    undo();
    expect(get<FurnitureItem>('f').position).toEqual({ x: 0, y: 0 });
    redo();
    expect(get<FurnitureItem>('f').position).toEqual({ x: 5, y: 0 });
  });

  it('leaves no trace of a canceled drag', () => {
    openPlan([furniture('f', 0, 0)]);
    beginChange();
    store().updateElements(0, { f: { position: { x: 3, y: 0 } } });
    cancelChange();
    expect(steps()).toBe(0);
    expect(get<FurnitureItem>('f').position.x).toBe(0);
  });

  it('counts a group of edits as one', () => {
    asOneChange(() => { store().insertElements(0, box(3, 3)); store().setProjectMeta({ name: 'x' }); });
    expect(steps()).toBe(1);
  });

  it('forgets the previous project', () => {
    store().insertElements(0, box(3, 3));
    store().newProject();
    expect(steps()).toBe(0);
  });

  it('is not used up by switching floors', () => {
    store().addFloor();
    const count = steps();
    store().setActiveFloor(0);
    expect(steps()).toBe(count);
  });
});

describe('editing', () => {
  it('deletes a wall together with its door', () => {
    openPlan([...box(5, 4), door('d', 'top', 0.5)]);
    ui().select(['top']);
    deleteSelection();
    expect(elements().top).toBeUndefined();
    expect(elements().d).toBeUndefined();
  });

  it('copies a wall with its door to a new wall', () => {
    openPlan([wall('a', 0, 0, 5, 0), door('d', 'a', 0.5)]);
    ui().select(['a']);
    expect(copySelection()).toBe(true);
    paste();
    expect(all<Wall>('wall')).toHaveLength(2);
    const copy = all<Door>('door').find((el) => el.id !== 'd')!;
    expect(copy.wallId).not.toBe('a');
    expect(elements()[copy.wallId]).toBeDefined();
  });

  it('pastes on the floor that is open', () => {
    openPlan([furniture('f', 0, 0)]);
    ui().select(['f']);
    copySelection();
    store().addFloor();
    store().setActiveFloor(1);
    paste();
    const [copy] = all<FurnitureItem>('furniture', 1);
    expect(copy.floorIndex).toBe(1);
  });

  it('duplicates in one step and selects the copy', () => {
    openPlan([furniture('f', 0, 0)]);
    ui().select(['f']);
    duplicateSelection();
    expect(steps()).toBe(1);
    expect(ui().selectedIds).toHaveLength(1);
    expect(ui().selectedIds[0]).not.toBe('f');
  });

  it('does not delete or turn what is locked', () => {
    openPlan([furniture('f', 0, 0, { locked: true })]);
    ui().select(['f']);
    deleteSelection();
    rotateSelection(90);
    expect(get<FurnitureItem>('f').rotation).toBe(0);
  });

  it('aligns furniture by its edges', () => {
    openPlan([furniture('a', 0, 0), furniture('b', 5, 3, { width: 1 })]);
    ui().select(['a', 'b']);
    alignSelection('left');
    expect(get<FurnitureItem>('b').position.x - 0.5).toBeCloseTo(get<FurnitureItem>('a').position.x - 1.1);
  });

  it('changes the stacking order', () => {
    openPlan([furniture('a', 0, 0), furniture('b', 0, 0)]);
    ui().select(['a']);
    reorderSelection('front');
    expect(Object.keys(elements())).toEqual(['b', 'a']);
  });

  it('selects only what can be edited', () => {
    openPlan([furniture('a', 0, 0), furniture('b', 0, 0, { locked: true }), furniture('c', 0, 0, { visible: false })]);
    selectAll();
    expect(ui().selectedIds).toEqual(['a']);
  });
});

describe('plan commands', () => {
  it('adds each missing room once', () => {
    openPlan([...box(6, 4), wall('mid', 2, 0, 2, 4)]);
    detectAllRooms();
    expect(rooms()).toHaveLength(2);
    detectAllRooms();
    expect(rooms()).toHaveLength(2);
  });

  it('replaces the exterior dimensions instead of stacking them', () => {
    openPlan(box(6, 4));
    dimensionExterior();
    const count = all('dimension').length;
    expect(count).toBeGreaterThan(0);
    dimensionExterior();
    expect(all('dimension')).toHaveLength(count);
  });

  it('opens a sample house with five separate rooms, in one step', () => {
    openSamplePlan();
    expect(steps()).toBe(1);
    expect(rooms().map((room) => room.label).sort()).toEqual(['Bathroom', 'Bedroom', 'Kitchen', 'Living room', 'Main bedroom']);
    const total = rooms().reduce((sum, room) => sum + room.area, 0);
    expect(total).toBeGreaterThan(70);
    expect(total).toBeLessThan(9.8 * 7.8);
    for (const opening of [...all<Door>('door'), ...all('window')] as Door[]) {
      expect(opening.position).toBeGreaterThan(0);
      expect(opening.position).toBeLessThan(1);
      expect(get<Wall>(opening.wallId).openings).toContain(opening.id);
    }
  });
});

describe('floors', () => {
  it('copies openings to the walls of the new floor', () => {
    openPlan([...box(5, 4), door('d', 'top', 0.5)]);
    store().duplicateFloor(0);
    const [copy] = all<Door>('door', 1);
    expect(elements(1)[copy.wallId]?.type).toBe('wall');
    expect(elements(0)[copy.wallId]).toBeUndefined();
    expect(copy.floorIndex).toBe(1);
  });

  it('renumbers the floors above a removed one', () => {
    store().addFloor();
    store().addFloor();
    store().insertElements(2, [furniture('f', 0, 0)]);
    store().removeFloor(1);
    expect(get('f', 1).floorIndex).toBe(1);
  });
});

describe('project files', () => {
  it('survive a round trip', () => {
    openPlan([...box(5, 4), door('d', 'top', 0.5)]);
    detectAllRooms();
    const saved = store().getProjectJSON();
    const before = elements();
    store().newProject();
    store().loadProject(parseProject(saved)!);
    expect(elements()).toEqual(before);
  });

  it('from earlier versions keep their room areas', () => {
    const old = { id: 'p', name: 'Casa', floors: [{ id: 'f', name: 'PB', elements: {
      ...Object.fromEntries(box(5, 4).map((el) => [el.id, el])),
      r: { id: 'r', type: 'room', label: 'Sala', color: '#fff', area: 20, wallIds: ['top', 'right', 'bottom', 'left'],
        polygon: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }] },
      bad: null, unknown: { type: 'spaceship' },
    } }] } as unknown as Project;
    store().loadProject(old);
    expect(store().project).toMatchObject({ areaBasis: 'centerline', scale: '1:100', paperSize: 'A4', displayUnit: 'm' });
    expect(get<Room>('r').area).toBe(20);
    expect(elements().bad).toBeUndefined();
    expect(elements().unknown).toBeUndefined();
  });

  it('are told apart from other files', () => {
    expect(parseProject('not json')).toBeNull();
    expect(parseProject('{"id":"a"}')).toBeNull();
    expect(parseProject('{"id":"a","name":"b","floors":[]}')).toBeNull();
    const polluted = parseProject('{"id":"a","name":"b","floors":[{"elements":{}}],"__proto__":{"hacked":true}}');
    expect((polluted as unknown as { hacked?: boolean }).hacked).toBeUndefined();
  });

  it('get names that keep accents and drop what Windows refuses', () => {
    expect(toFileName('Casa Peñón: 2º piso?')).toBe('Casa Peñón 2º piso');
    expect(toFileName(' ... ')).toBe('plano');
  });

  it('from earlier versions show the texts that were white on paper', () => {
    const text = (color: string) => ({ id: 't', type: 'text', text: 'a', position: { x: 0, y: 0 }, fontSize: 25, color, rotation: 0 });
    const file = (areaBasis?: string) => ({ id: 'p', name: 'Casa', areaBasis, floors: [{ id: 'f', name: 'PB', elements: { t: text('#FFFFFF') } }] }) as unknown as Project;
    store().loadProject(file());
    expect(get<TextLabel>('t').color).toBe('#2c2c2c');
    store().loadProject(file('net'));
    expect(get<TextLabel>('t').color).toBe('#FFFFFF');
  });

  it('start new texts in a color that shows on paper', () => {
    const id = store().addText({ floorIndex: 0, locked: false, visible: true, text: 'a', position: { x: 0, y: 0 }, fontSize: 25, fontFamily: 'sans-serif', color: '#2c2c2c', rotation: 0 } as Omit<TextLabel, 'id' | 'type'>);
    expect(get<TextLabel>(id).color).not.toBe('#ffffff');
  });
});

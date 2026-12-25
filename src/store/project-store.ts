import type { FloorMaterial } from '@/types/materials';
import { create } from 'zustand';
import { temporal } from 'zundo';
import { generateId } from '@/utils/id.ts';
import { DEFAULT_FLOOR_HEIGHT } from '@/utils/constants.ts';
import { t } from '@/utils/i18n.ts';
import { moveElements, reconcile } from '@/engine/geometry/floor-edits.ts';
import type { Elements, Patches } from '@/engine/geometry/floor-edits.ts';
import { syncRooms } from '@/engine/geometry/room-sync.ts';
import { normalizeProject } from './normalize-project.ts';
import type { AreaBasis, Project, Floor, PaperSize, ScaleRatio, FacadeDirection } from '@/types/project.ts';
import type { DisplayUnit } from '@/utils/units.ts';
import type {
  Wall,
  Door,
  Window,
  Room,
  FurnitureItem,
  TextLabel,
  DimensionLine,
  ArchLine,
  Stair,
  Shape,
  AnyElement,
} from '@/types/elements.ts';

// ---------------------------------------------------------------------------
// Store state & actions interface
// ---------------------------------------------------------------------------

interface ProjectState {
  project: Project;
}

interface ProjectActions {
  // --- Element creation (returns new ID) ---
  addWall: (wall: Omit<Wall, 'id' | 'type'>) => string;
  addDoor: (door: Omit<Door, 'id' | 'type'>) => string;
  addWindow: (win: Omit<Window, 'id' | 'type'>) => string;
  addRoom: (room: Omit<Room, 'id' | 'type'>) => string;
  addFurniture: (item: Omit<FurnitureItem, 'id' | 'type'>) => string;
  addText: (label: Omit<TextLabel, 'id' | 'type'>) => string;
  addDimension: (dim: Omit<DimensionLine, 'id' | 'type'>) => string;
  addArchLine: (line: Omit<ArchLine, 'id' | 'type'>) => string;
  addStair: (stair: Omit<Stair, 'id' | 'type'>) => string;
  addShape: (shape: Omit<Shape, 'id' | 'type'>) => string;

  /** Add ready-made elements (paste, templates). IDs must be new. */
  insertElements: (floorIndex: number, elements: AnyElement[]) => void;

  // --- Element mutation ---
  updateElement: (floorIndex: number, id: string, patch: Partial<AnyElement>) => void;
  /**
   * Change several elements at once. During a drag, pass the elements as they
   * were when it began so every step is computed from the same starting point.
   */
  updateElements: (floorIndex: number, patches: Patches, base?: Elements) => void;
  removeElement: (floorIndex: number, id: string) => void;
  removeElements: (floorIndex: number, ids: string[]) => void;
  moveElements: (floorIndex: number, ids: string[], dx: number, dy: number) => void;
  /** Move elements to the front or back of the drawing order. */
  reorderElements: (floorIndex: number, ids: string[], to: 'front' | 'back') => void;

  // --- Project-level ---
  setScale: (scale: ScaleRatio) => void;
  setPaperSize: (size: PaperSize) => void;
  setAreaBasis: (basis: AreaBasis) => void;
  setNorthAngle: (angle: number) => void;
  setFrontDirection: (dir: FacadeDirection) => void;
  setDisplayUnit: (unit: DisplayUnit) => void;
  setProjectMeta: (meta: Partial<{ name: string; author: string }>) => void;
  addFloor: () => void;
  duplicateFloor: (index: number) => void;
  removeFloor: (index: number) => void;
  renameFloor: (index: number, name: string) => void;
  setFloorHeight: (index: number, height: number) => void;
  setFloorMaterial: (index: number, material: FloorMaterial | undefined) => void;
  setActiveFloor: (index: number) => void;
  loadProject: (data: Project) => void;
  getProjectJSON: () => string;
  newProject: (name?: string) => void;
  clearCanvas: () => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createDefaultProject(name = t('project.untitled')): Project {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    name,
    author: '',
    createdAt: now,
    updatedAt: now,
    units: 'meters',
    displayUnit: 'm' as DisplayUnit,
    scale: '1:100',
    paperSize: 'A4',
    areaBasis: 'net',
    northAngle: 0,
    frontDirection: 'north',
    floors: [
      {
        id: generateId(),
        name: t('floor.ground'),
        level: 0,
        height: DEFAULT_FLOOR_HEIGHT,
        elements: {},
      },
    ],
    activeFloorIndex: 0,
  };
}

/** Apply an edit to one floor and restore the links between its elements. */
function editFloor(
  project: Project,
  floorIndex: number,
  edit: (elements: Elements) => Elements,
  base?: Elements,
): Project {
  const floor = project.floors[floorIndex];
  if (!floor) return project;
  const from = base ?? floor.elements;
  const edited = edit(from);
  if (edited === floor.elements) return project;
  const elements = reconcile(from, edited, project.areaBasis ?? 'centerline');
  return touch({
    ...project,
    floors: project.floors.map((item, i) => (i === floorIndex ? { ...item, elements } : item)),
  });
}

function applyPatches(elements: Elements, patches: Patches): Elements {
  let next = elements;
  for (const [id, patch] of Object.entries(patches)) {
    const el = elements[id];
    if (!el) continue;
    if (next === elements) next = { ...elements };
    next[id] = { ...el, ...patch, id, type: el.type } as AnyElement;
  }
  return next;
}

/** Give every element the index of the floor it is stored on. */
function withFloorIndex(floors: Floor[]): Floor[] {
  return floors.map((floor, index) => {
    if (Object.values(floor.elements).every((el) => el.floorIndex === index)) return floor;
    return {
      ...floor,
      elements: Object.fromEntries(Object.entries(floor.elements).map(([id, el]) => [id, { ...el, floorIndex: index }])),
    };
  });
}

/** Switching floors or restamping the time is navigation, not an edit. */
function sameDocument(a: Project, b: Project): boolean {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Project>;
  keys.delete('activeFloorIndex');
  keys.delete('updatedAt');
  return [...keys].every((key) => a[key] === b[key]);
}

/** Stamp the updatedAt field with current time. */
function touch(project: Project): Project {
  return { ...project, updatedAt: new Date().toISOString() };
}

/** Copy elements with fresh ids, keeping the links between the copies. */
export function cloneElements(elements: AnyElement[]): AnyElement[] {
  const ids = new Map(elements.map((el) => [el.id, generateId()]));
  return elements.map((el) => {
    const copy = { ...structuredClone(el), id: ids.get(el.id)! };
    if (copy.type === 'door' || copy.type === 'window') copy.wallId = ids.get(copy.wallId) ?? copy.wallId;
    else if (copy.type === 'wall') copy.openings = copy.openings.flatMap((id) => ids.get(id) ?? []);
    else if (copy.type === 'room') copy.wallIds = copy.wallIds.map((id) => ids.get(id) ?? id);
    return copy;
  });
}

let lastEdit: { key: string; time: number; project: Project | null } = { key: '', time: 0, project: null };

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useProjectStore = create<ProjectState & ProjectActions>()(
  temporal(
    (set, get) => {
      const edit = (floorIndex: number, change: (elements: Elements) => Elements, base?: Elements) =>
        set((state) => {
          const project = editFloor(state.project, floorIndex, change, base);
          return project === state.project ? state : { project };
        });
      const add = (element: { type: AnyElement['type']; floorIndex: number }): string => {
        const id = generateId();
        edit(element.floorIndex, (elements) => ({ ...elements, [id]: { ...element, id } as AnyElement }));
        return id;
      };

      return {
      // ---- Initial state ----
      project: createDefaultProject(),

      // ----------------------------------------------------------------
      // Element creation
      // ----------------------------------------------------------------

      addWall: (element) => add({ ...element, type: 'wall' }),
      addDoor: (element) => add({ ...element, type: 'door' }),
      addWindow: (element) => add({ ...element, type: 'window' }),
      addRoom: (element) => add({ ...element, type: 'room' }),
      addFurniture: (element) => add({ ...element, type: 'furniture' }),
      addText: (element) => add({ ...element, type: 'text' }),
      addDimension: (element) => add({ ...element, type: 'dimension' }),
      addArchLine: (element) => add({ ...element, type: 'archline' }),
      addStair: (element) => add({ ...element, type: 'stair' }),
      addShape: (element) => add({ ...element, type: 'shape' }),

      insertElements: (floorIndex, elements) => edit(floorIndex, (current) => ({
        ...current,
        ...Object.fromEntries(elements.map((el) => [el.id, { ...el, floorIndex }])),
      })),

      // ----------------------------------------------------------------
      // Element mutation
      // ----------------------------------------------------------------

      updateElement: (floorIndex, id, patch) => {
        // Typing in a field writes on every keystroke; keep that as one undo step.
        const key = `${id}:${Object.keys(patch).sort().join()}`;
        const now = Date.now();
        const history = useProjectStore.temporal.getState();
        const merge = history.isTracking && key === lastEdit.key && now - lastEdit.time < 800 &&
          get().project === lastEdit.project;
        if (merge) history.pause();
        edit(floorIndex, (elements) => applyPatches(elements, { [id]: patch }));
        if (merge) history.resume();
        lastEdit = { key, time: now, project: get().project };
      },

      updateElements: (floorIndex, patches, base) =>
        edit(floorIndex, (elements) => applyPatches(elements, patches), base),

      removeElement: (floorIndex, id) => get().removeElements(floorIndex, [id]),

      removeElements: (floorIndex, ids) => edit(floorIndex, (elements) => {
        const gone = new Set(ids.filter((id) => elements[id]));
        if (!gone.size) return elements;
        return Object.fromEntries(Object.entries(elements).filter(([id]) => !gone.has(id)));
      }),

      moveElements: (floorIndex, ids, dx, dy) => edit(floorIndex, (elements) =>
        applyPatches(elements, moveElements(elements, ids, { x: dx, y: dy }))),

      reorderElements: (floorIndex, ids, to) => edit(floorIndex, (elements) => {
        const chosen = new Set(ids);
        const entries = Object.entries(elements);
        const picked = entries.filter(([id]) => chosen.has(id));
        if (!picked.length) return elements;
        const rest = entries.filter(([id]) => !chosen.has(id));
        return Object.fromEntries(to === 'front' ? [...rest, ...picked] : [...picked, ...rest]);
      }),

      // ----------------------------------------------------------------
      // Project-level actions
      // ----------------------------------------------------------------

      setScale: (scale) => {
        set((state) => ({
          project: touch({ ...state.project, scale }),
        }));
      },

      setPaperSize: (paperSize) => {
        set((state) => ({ project: touch({ ...state.project, paperSize }) }));
      },

      setAreaBasis: (areaBasis) => {
        set((state) => ({
          project: touch({
            ...state.project,
            areaBasis,
            floors: state.project.floors.map((floor) => ({ ...floor, elements: syncRooms(floor.elements, areaBasis) })),
          }),
        }));
      },

      setNorthAngle: (angle) => {
        const normalized = ((angle % 360) + 360) % 360;
        set((state) => ({
          project: touch({ ...state.project, northAngle: normalized }),
        }));
      },

      setFrontDirection: (dir) => {
        set((state) => ({
          project: touch({ ...state.project, frontDirection: dir }),
        }));
      },

      setDisplayUnit: (unit) => {
        set((state) => ({
          project: touch({ ...state.project, displayUnit: unit }),
        }));
      },

      setProjectMeta: (meta) => {
        set((state) => ({
          project: touch({ ...state.project, ...meta }),
        }));
      },

      addFloor: () => {
        set((state) => {
          const floorCount = state.project.floors.length;
          const newFloor: Floor = {
            id: generateId(),
            name: `${t('floor.level')} ${floorCount}`,
            level: floorCount,
            height: DEFAULT_FLOOR_HEIGHT,
            elements: {},
          };
          return {
            project: touch({
              ...state.project,
              floors: [...state.project.floors, newFloor],
            }),
          };
        });
      },

      duplicateFloor: (index) => {
        set((state) => {
          if (index < 0 || index >= state.project.floors.length) return state;
          const source = state.project.floors[index];

          const newElements = Object.fromEntries(
            cloneElements(Object.values(source.elements)).map((el) => [el.id, el]),
          );

          const newFloor: Floor = {
            id: generateId(),
            name: `${source.name} (${t('floor.copy')})`,
            level: state.project.floors.length,
            height: source.height,
            material: source.material,
            elements: newElements,
          };

          const newFloors = withFloorIndex([
            ...state.project.floors.slice(0, index + 1),
            newFloor,
            ...state.project.floors.slice(index + 1),
          ]);

          return {
            project: touch({
              ...state.project,
              floors: newFloors,
              activeFloorIndex: index + 1,
            }),
          };
        });
      },

      removeFloor: (index) => {
        set((state) => {
          // Must keep at least one floor
          if (state.project.floors.length <= 1) return state;
          if (index < 0 || index >= state.project.floors.length) return state;

          const newFloors = withFloorIndex(state.project.floors.filter((_, i) => i !== index));
          // Stay on the same floor when one below it goes away.
          const active = state.project.activeFloorIndex;
          const newActiveIndex = Math.min(active > index ? active - 1 : active, newFloors.length - 1);

          return {
            project: touch({
              ...state.project,
              floors: newFloors,
              activeFloorIndex: newActiveIndex,
            }),
          };
        });
      },

      setFloorHeight: (index, height) => {
        set((state) => {
          const floor = state.project.floors[index];
          if (!floor || floor.height === height || !(height > 0)) return state;
          const floors = state.project.floors.map((item, i) => i === index ? { ...item, height } : item);
          return { project: touch({ ...state.project, floors }) };
        });
      },

      setFloorMaterial: (index, material) => {
        set((state) => {
          const floor = state.project.floors[index];
          if (!floor || floor.material === material) return state;
          const floors = state.project.floors.map((item, i) => i === index ? { ...item, material } : item);
          return { project: touch({ ...state.project, floors }) };
        });
      },

      renameFloor: (index, name) => {
        set((state) => {
          if (index < 0 || index >= state.project.floors.length) return state;
          const trimmed = name.trim();
          if (!trimmed) return state;

          const newFloors = state.project.floors.map((f, i) =>
            i === index ? { ...f, name: trimmed } : f,
          );
          return {
            project: touch({ ...state.project, floors: newFloors }),
          };
        });
      },

      setActiveFloor: (index) => {
        set((state) => {
          if (index < 0 || index >= state.project.floors.length || index === state.project.activeFloorIndex) return state;
          return {
            project: { ...state.project, activeFloorIndex: index },
          };
        });
      },

      loadProject: (data) => {
        set({ project: normalizeProject(data) });
        useProjectStore.temporal.getState().clear();
      },

      getProjectJSON: () => {
        return JSON.stringify(get().project, null, 2);
      },

      newProject: (name) => {
        set({ project: createDefaultProject(name) });
        useProjectStore.temporal.getState().clear();
      },

      clearCanvas: () => {
        set((state) => ({
          project: touch({
            ...state.project,
            floors: state.project.floors.map((floor) => ({
              ...floor,
              elements: {},
            })),
          }),
        }));
      },
      };
    },
    {
      limit: 100,
      partialize: (state) => ({ project: state.project }),
      equality: (past, current) => sameDocument(past.project, current.project),
    },
  ),
);

import { create } from 'zustand';
import type { Point, Rect } from '@/types/geometry.ts';
import type { ToolType, ToolState } from '@/types/tools.ts';
import type { ViewMode, FacadeDirection } from '@/types/project.ts';
import type { ArchLineStyle, DoorStyle, WindowStyle, StairStyle, WallFillPattern, ShapeKind } from '@/types/elements.ts';
import type { Language } from '@/utils/i18n.ts';

// ---------------------------------------------------------------------------
// UI state & actions interface
// ---------------------------------------------------------------------------

export type SidebarTab = 'properties' | 'library' | 'layers';
export type SaveStatus = 'saved' | 'saving' | 'failed';

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
  action?: { label: string; run: () => void };
}

/** `other` is the optional second choice, such as saving first. */
export type ConfirmAnswer = 'confirm' | 'other' | 'cancel';

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  otherLabel?: string;
  danger?: boolean;
  resolve: (answer: ConfirmAnswer) => void;
}

interface UIState {
  activeTool: ToolType;
  toolState: ToolState;
  viewMode: ViewMode;
  zoom: number;
  panOffset: Point;
  selectedIds: string[];
  hoveredId: string | null;
  showGrid: boolean;
  snapEnabled: boolean;
  gridSize: number; // meters; 0 follows the zoom level
  orthoEnabled: boolean;
  showRulers: boolean;
  /** Show the floor under the active one in gray, and snap to it. */
  showFloorBelow: boolean;
  cursorWorldPos: Point;
  /** Size of the drawing area in CSS pixels. */
  viewport: { width: number; height: number };
  showDimensions: boolean;
  saveStatus: SaveStatus;
  toasts: Toast[];
  confirmRequest: ConfirmRequest | null;
  commandPaletteOpen: boolean;
  shortcutsOpen: boolean;
  contextMenu: { x: number; y: number; world: Point } | null;
  /** Text label or room whose name is being typed on the canvas. */
  editingId: string | null;
  /** The element being named was just placed. */
  editingNew: boolean;
  activeStampId: string | null;
  cutLineStart: Point | null;
  cutLineEnd: Point | null;
  facadeDirection: FacadeDirection;
  exportDialogOpen: boolean;
  supportDialogOpen: boolean;
  suggestionDialogOpen: boolean;
  rightSidebarOpen: boolean;
  rightSidebarTab: SidebarTab;
  leftSidebarOpen: boolean;
  isMobile: boolean;
  activeArchLineStyle: ArchLineStyle;
  activeDoorStyle: DoorStyle;
  activeWindowStyle: WindowStyle;
  activeStairStyle: StairStyle;
  isoRotation: number; // degrees, rotation around vertical axis for isometric view
  isoElevation: number; // degrees, tilt angle for isometric view (0 = flat, 90 = top-down)
  sectionDirection: FacadeDirection; // direction of section cut
  sectionOffset: number; // meters offset from center for section cut line
  clipboard: string | null; // JSON string of copied elements
  language: Language;
  /** Draw walls one by one, or four at a time as a rectangle. */
  wallMode: 'line' | 'rect';
  // Wall defaults — persist across new wall draws until changed
  wallDefaults: {
    thickness: number;
    height: number;
    color: string;
    fillColor: string;
    fillPattern: WallFillPattern;
  };
  // Shape tool state
  activeShapeKind: ShapeKind;
  shapeDefaults: {
    filled: boolean;
    fillColor: string;
    strokeColor: string;
    strokeWidth: number;
  };
}

interface UIActions {
  setTool: (tool: ToolType) => void;
  setToolState: (state: ToolState) => void;
  setViewMode: (mode: ViewMode) => void;
  setZoom: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  /** Zoom while keeping the point under `anchor` (canvas pixels) in place. */
  zoomBy: (factor: number, anchor?: Point) => void;
  /** Center a world rectangle and zoom so it fills the drawing area. */
  fitRect: (rect: Rect, maxZoom?: number) => void;
  setViewport: (width: number, height: number) => void;
  setPan: (offset: Point) => void;
  panBy: (dx: number, dy: number) => void;
  select: (ids: string[]) => void;
  addToSelection: (id: string) => void;
  clearSelection: () => void;
  setHovered: (id: string | null) => void;
  setCursorPos: (pos: Point) => void;
  toggleGrid: () => void;
  toggleSnap: () => void;
  toggleDimensions: () => void;
  toggleOrtho: () => void;
  toggleRulers: () => void;
  toggleFloorBelow: () => void;
  setGridSize: (size: number) => void;
  setSaveStatus: (status: SaveStatus) => void;
  notify: (message: string, kind?: Toast['kind'], action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
  confirm: (request: Omit<ConfirmRequest, 'resolve'>) => Promise<ConfirmAnswer>;
  resolveConfirm: (answer: ConfirmAnswer) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setContextMenu: (menu: UIState['contextMenu']) => void;
  setEditing: (id: string | null, isNew?: boolean) => void;
  setActiveStamp: (stampId: string | null) => void;
  setCutLine: (start: Point | null, end: Point | null) => void;
  setFacadeDirection: (dir: FacadeDirection) => void;
  setExportDialogOpen: (open: boolean) => void;
  setSupportDialogOpen: (open: boolean) => void;
  setSuggestionDialogOpen: (open: boolean) => void;
  toggleRightSidebar: () => void;
  setRightSidebarTab: (tab: SidebarTab) => void;
  /** Open the right panel on a tab. */
  showPanel: (tab: SidebarTab) => void;
  toggleLeftSidebar: () => void;
  setIsMobile: (isMobile: boolean) => void;
  setArchLineStyle: (style: ArchLineStyle) => void;
  setDoorStyle: (style: DoorStyle) => void;
  setWindowStyle: (style: WindowStyle) => void;
  setStairStyle: (style: StairStyle) => void;
  setIsoRotation: (angle: number) => void;
  setIsoElevation: (angle: number) => void;
  setSectionDirection: (dir: FacadeDirection) => void;
  setSectionOffset: (offset: number) => void;
  setClipboard: (data: string | null) => void;
  setLanguage: (lang: Language) => void;
  setWallMode: (mode: UIState['wallMode']) => void;
  setWallDefaults: (defaults: Partial<UIState['wallDefaults']>) => void;
  setShapeKind: (kind: ShapeKind) => void;
  setShapeDefaults: (defaults: Partial<UIState['shapeDefaults']>) => void;
}

// ---------------------------------------------------------------------------
// Zoom constants
// ---------------------------------------------------------------------------

const ZOOM_IN_FACTOR = 1.2;
const ZOOM_OUT_FACTOR = 1 / ZOOM_IN_FACTOR;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 50;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/** Screen pixels covered by one meter at a zoom of 1. */
const BASE_PPM = 100;

const INITIAL_IS_MOBILE = typeof window !== 'undefined' && window.innerWidth < 768;

// ---------------------------------------------------------------------------
// Preferences kept between visits
// ---------------------------------------------------------------------------

const PREFERENCES_KEY = 'easyplans-preferences';
const preferenceKeys = [
  'language', 'showGrid', 'snapEnabled', 'gridSize', 'orthoEnabled', 'showRulers', 'showDimensions', 'showFloorBelow', 'wallDefaults',
] as const;
type Preferences = Pick<UIState, (typeof preferenceKeys)[number]>;

function readPreferences(defaults: Preferences): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '{}') as Partial<Preferences>;
    const known = Object.fromEntries(preferenceKeys
      .filter((key) => typeof saved[key] === typeof defaults[key] && saved[key] !== null)
      .map((key) => [key, saved[key]]));
    const merged = { ...defaults, ...known } as Preferences;
    return {
      ...merged,
      language: merged.language === 'en' ? 'en' : 'es',
      wallDefaults: { ...defaults.wallDefaults, ...merged.wallDefaults },
    };
  } catch {
    return defaults;
  }
}

let nextToastId = 1;

// ---------------------------------------------------------------------------
// Store (not tracked by undo/redo)
// ---------------------------------------------------------------------------

export const useUIStore = create<UIState & UIActions>()((set, get) => ({
  // ---- Initial state ----
  activeTool: 'select',
  toolState: 'idle',
  viewMode: 'plan',
  zoom: 1.0,
  panOffset: { x: 0, y: 0 },
  selectedIds: [],
  hoveredId: null,
  cursorWorldPos: { x: 0, y: 0 },
  viewport: { width: 0, height: 0 },
  saveStatus: 'saved',
  toasts: [],
  confirmRequest: null,
  commandPaletteOpen: false,
  shortcutsOpen: false,
  contextMenu: null,
  editingId: null,
  editingNew: false,
  activeStampId: null,
  cutLineStart: null,
  cutLineEnd: null,
  facadeDirection: 'south',
  exportDialogOpen: false,
  supportDialogOpen: false,
  suggestionDialogOpen: false,
  rightSidebarOpen: !INITIAL_IS_MOBILE,
  rightSidebarTab: 'properties',
  leftSidebarOpen: !INITIAL_IS_MOBILE,
  isMobile: INITIAL_IS_MOBILE,
  activeArchLineStyle: 'colindancia',
  activeDoorStyle: 'single',
  activeWindowStyle: 'single',
  activeStairStyle: 'straight',
  isoRotation: 45,
  isoElevation: 30,
  sectionDirection: 'south' as FacadeDirection,
  sectionOffset: 0,
  clipboard: null,
  wallMode: 'line',
  ...readPreferences({
    language: 'es',
    showGrid: true,
    snapEnabled: true,
    gridSize: 0,
    orthoEnabled: false,
    showRulers: true,
    showFloorBelow: true,
    showDimensions: true,
    wallDefaults: {
      thickness: 0.15,
      height: 2.8,
      color: '#000000',
      fillColor: '#ffffff',
      fillPattern: 'solid',
    },
  }),
  activeShapeKind: 'rectangle' as ShapeKind,
  shapeDefaults: {
    filled: false,
    fillColor: '#cccccc',
    strokeColor: '#000000',
    strokeWidth: 0.02,
  },

  // ---- Actions ----

  setTool: (tool) =>
    set({ activeTool: tool, toolState: 'idle' }),

  setToolState: (state) =>
    set({ toolState: state }),

  setViewMode: (mode) =>
    set({ viewMode: mode === 'isometric' ? 'isometric' : 'plan' }),

  setZoom: (zoom) =>
    set({ zoom: clampZoom(zoom) }),

  zoomIn: () => get().zoomBy(ZOOM_IN_FACTOR),

  zoomOut: () => get().zoomBy(ZOOM_OUT_FACTOR),

  zoomBy: (factor, anchor) =>
    set((s) => {
      const zoom = clampZoom(s.zoom * factor);
      const ratio = zoom / s.zoom;
      // Offsets are measured from the middle of the drawing area.
      const x = anchor ? anchor.x - s.viewport.width / 2 : 0;
      const y = anchor ? anchor.y - s.viewport.height / 2 : 0;
      return {
        zoom,
        panOffset: { x: x - (x - s.panOffset.x) * ratio, y: y - (y - s.panOffset.y) * ratio },
      };
    }),

  fitRect: (rect, maxZoom = 4) =>
    set((s) => {
      if (!s.viewport.width || !s.viewport.height) return s;
      const margin = Math.min(72, s.viewport.width * 0.1, s.viewport.height * 0.1);
      const zoom = clampZoom(Math.min(
        maxZoom,
        (s.viewport.width - margin * 2) / (Math.max(rect.width, 0.5) * BASE_PPM),
        (s.viewport.height - margin * 2) / (Math.max(rect.height, 0.5) * BASE_PPM),
      ));
      return {
        zoom,
        panOffset: {
          x: -(rect.x + rect.width / 2) * BASE_PPM * zoom,
          y: -(rect.y + rect.height / 2) * BASE_PPM * zoom,
        },
      };
    }),

  setViewport: (width, height) =>
    set((s) => (s.viewport.width === width && s.viewport.height === height ? s : { viewport: { width, height } })),

  setPan: (offset) =>
    set({ panOffset: offset }),

  panBy: (dx, dy) =>
    set((s) => ({
      panOffset: { x: s.panOffset.x + dx, y: s.panOffset.y + dy },
    })),

  select: (ids) =>
    set({ selectedIds: ids }),

  addToSelection: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id)
        ? s.selectedIds
        : [...s.selectedIds, id],
    })),

  clearSelection: () =>
    set({ selectedIds: [] }),

  setHovered: (id) =>
    set((s) => (s.hoveredId === id ? s : { hoveredId: id })),

  setCursorPos: (pos) =>
    set({ cursorWorldPos: pos }),

  toggleGrid: () =>
    set((s) => ({ showGrid: !s.showGrid })),

  toggleSnap: () =>
    set((s) => ({ snapEnabled: !s.snapEnabled })),

  toggleDimensions: () =>
    set((s) => ({ showDimensions: !s.showDimensions })),

  toggleOrtho: () =>
    set((s) => ({ orthoEnabled: !s.orthoEnabled })),

  toggleRulers: () =>
    set((s) => ({ showRulers: !s.showRulers })),

  toggleFloorBelow: () =>
    set((s) => ({ showFloorBelow: !s.showFloorBelow })),

  setGridSize: (size) =>
    set({ gridSize: Math.max(0, size) }),

  setSaveStatus: (status) =>
    set((s) => (s.saveStatus === status ? s : { saveStatus: status })),

  notify: (message, kind = 'info', action) => {
    const id = nextToastId++;
    set((s) => ({ toasts: [...s.toasts.filter((toast) => toast.message !== message), { id, message, kind, action }].slice(-3) }));
    setTimeout(() => get().dismissToast(id), kind === 'error' || action ? 8000 : 3500);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((toast) => toast.id !== id) })),

  confirm: (request) =>
    new Promise((resolve) => {
      get().confirmRequest?.resolve('cancel');
      set({ confirmRequest: { ...request, resolve } });
    }),

  resolveConfirm: (answer) => {
    const request = get().confirmRequest;
    set({ confirmRequest: null });
    request?.resolve(answer);
  },

  setCommandPaletteOpen: (open) =>
    set({ commandPaletteOpen: open }),

  setShortcutsOpen: (open) =>
    set({ shortcutsOpen: open }),

  setContextMenu: (menu) =>
    set({ contextMenu: menu }),

  setEditing: (id, isNew = false) =>
    set({ editingId: id, editingNew: isNew }),

  setActiveStamp: (stampId) =>
    set({ activeStampId: stampId }),

  setCutLine: (start, end) =>
    set({ cutLineStart: start, cutLineEnd: end }),

  setFacadeDirection: (dir) =>
    set({ facadeDirection: dir }),

  setExportDialogOpen: (open) =>
    set({ exportDialogOpen: open }),

  setSupportDialogOpen: (open) =>
    set({ supportDialogOpen: open }),

  setSuggestionDialogOpen: (open) =>
    set({ suggestionDialogOpen: open }),

  setRightSidebarTab: (tab) => set({ rightSidebarTab: tab }),

  showPanel: (tab) => set({ rightSidebarTab: tab, rightSidebarOpen: true }),

  toggleRightSidebar: () =>
    set((s) => ({ rightSidebarOpen: !s.rightSidebarOpen })),

  toggleLeftSidebar: () =>
    set((s) => ({ leftSidebarOpen: !s.leftSidebarOpen })),

  setIsMobile: (isMobile) =>
    set({ isMobile }),

  setArchLineStyle: (style) =>
    set({ activeArchLineStyle: style }),

  setDoorStyle: (style) =>
    set({ activeDoorStyle: style }),

  setWindowStyle: (style) =>
    set({ activeWindowStyle: style }),

  setStairStyle: (style) =>
    set({ activeStairStyle: style }),

  setIsoRotation: (angle) =>
    set({ isoRotation: angle }),

  setIsoElevation: (angle) =>
    set({ isoElevation: Math.min(89, Math.max(-5, angle)) }),

  setSectionDirection: (dir) =>
    set({ sectionDirection: dir, sectionOffset: 0 }),

  setSectionOffset: (offset) =>
    set({ sectionOffset: offset }),

  setClipboard: (data) =>
    set({ clipboard: data }),

  setLanguage: (lang) =>
    set({ language: lang }),

  setWallMode: (mode) =>
    set({ wallMode: mode }),

  setWallDefaults: (defaults) =>
    set((s) => ({
      wallDefaults: { ...s.wallDefaults, ...defaults },
    })),

  setShapeKind: (kind) =>
    set({ activeShapeKind: kind }),

  setShapeDefaults: (defaults) =>
    set((s) => ({
      shapeDefaults: { ...s.shapeDefaults, ...defaults },
    })),
}));

if (typeof window !== 'undefined') {
  useUIStore.subscribe((state, previous) => {
    if (preferenceKeys.every((key) => state[key] === previous[key])) return;
    try {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify(
        Object.fromEntries(preferenceKeys.map((key) => [key, state[key]])),
      ));
    } catch {
      // Private browsing or a full disk: preferences last for this visit only.
    }
  });
}

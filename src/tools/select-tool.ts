import type { Line, Point, Rect } from '@/types/geometry';
import type { AnyElement, Wall } from '@/types/elements';
import { BaseTool } from './base-tool';
import type { Readout, ReadoutField, ToolPreview } from './base-tool';
import { activeFloor, pixels, pixelsPerMeter, snapCursor, snapStep } from './tool-context';
import { dragHandle, findHandle, getHandles, handleCursor } from './handles';
import type { Handle } from './handles';
import { lineAngle } from './typed-line';
import { withFloorBelow } from '@/store/floor-below';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { beginChange, cancelChange, commitChange } from '@/store/history';
import type { Elements, Patches } from '@/engine/geometry/floor-edits';
import { isOpening, moveElements } from '@/engine/geometry/floor-edits';
import {
  getElementBounds, getElementBox, inRect, openingCenter, pickElements, unionRects,
} from '@/engine/geometry/element-geometry';
import { findOpeningSpot, openingGaps, slideOpening } from '@/engine/geometry/opening-placement';
import { alignRect, snapBoxToWalls } from '@/engine/snapping/object-snap';
import { roundTo } from '@/engine/snapping/grid';
import * as vec from '@/engine/math/vector';
import { nearestPointOnSegment, segmentLength } from '@/engine/math/line';
import { formatInUnit } from '@/utils/units';
import { t } from '@/utils/i18n';
import { duplicateElements, flipSelection, rotateSelection } from '@/commands/edit';

const DRAG_START_PIXELS = 4;
const HANDLE_REACH = 9;

type Phase =
  | { kind: 'idle' }
  /** Pressed, but not moved far enough to be a drag. */
  | { kind: 'pressed'; hit: AnyElement | null; wasSelected: boolean }
  | { kind: 'moving'; base: Elements; ids: string[]; delta: Point }
  | { kind: 'grip'; base: Elements; id: string; handle: Handle; point: Point }
  | { kind: 'marquee' };

/** Selects, moves and reshapes elements. */
export class SelectTool extends BaseTool {
  readonly name = 'select';

  private phase: Phase = { kind: 'idle' };
  private downWorld: Point = { x: 0, y: 0 };
  private downScreen: Point = { x: 0, y: 0 };
  private world: Point = { x: 0, y: 0 };
  /** Alt was held at mouse down, asking for a copy. */
  private copying = false;
  private hoverCursor = 'default';
  private lastClick: Point | null = null;

  getCursor(): string {
    if (this.phase.kind === 'moving') return this.copying ? 'copy' : 'move';
    if (this.phase.kind === 'grip') return this.phase.handle.kind === 'rotate' ? 'grabbing' : handleCursor(this.phase.handle);
    return this.hoverCursor;
  }

  onMouseDown(world: Point, screen: Point, event: MouseEvent): void {
    const ui = useUIStore.getState();
    this.downWorld = this.world = world;
    this.downScreen = screen;
    this.copying = event.altKey;

    const grip = this.gripAt(world);
    if (grip) {
      this.phase = { kind: 'grip', base: activeFloor().elements, id: grip.id, handle: grip.handle, point: grip.handle.point };
      beginChange();
      return;
    }

    const hit = this.pick(world);
    const wasSelected = hit !== null && ui.selectedIds.includes(hit.id);
    this.phase = { kind: 'pressed', hit, wasSelected };
    if (!hit || isBackground(hit)) return;
    if (event.shiftKey) {
      if (!wasSelected) ui.addToSelection(hit.id);
    } else if (!wasSelected) {
      ui.select([hit.id]);
    }
  }

  onMouseMove(world: Point, screen: Point, event: MouseEvent): void {
    this.world = world;
    if (this.phase.kind === 'idle') {
      this.hover(world);
      return;
    }
    if (this.phase.kind === 'pressed') {
      if (vec.distance(screen, this.downScreen) < DRAG_START_PIXELS) return;
      this.startDrag();
    }
    if (this.phase.kind === 'moving') this.move(world, event);
    else if (this.phase.kind === 'grip') this.reshape(world, event);
  }

  onMouseUp(world: Point, screen: Point, event: MouseEvent): void {
    const { phase } = this;
    this.world = world;
    this.phase = { kind: 'idle' };
    this.snap = null;
    if (phase.kind === 'moving' || phase.kind === 'grip') {
      commitChange();
      this.pruneSelection();
    } else if (phase.kind === 'marquee') {
      this.selectInside(event.shiftKey);
    } else if (phase.kind === 'pressed') {
      this.click(world, phase.hit, phase.wasSelected, event);
    }
    this.hover(world);
    this.downScreen = screen;
  }

  onDoubleClick(world: Point): void {
    const hit = pickElements(activeFloor().elements, world, pixels(4))[0];
    if (!hit) return;
    const ui = useUIStore.getState();
    ui.select([hit.id]);
    if (hit.type === 'text' || hit.type === 'room') {
      if (!hit.locked) ui.setEditing(hit.id);
    } else {
      ui.showPanel('properties');
    }
  }

  onKeyDown(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || this.phase.kind !== 'idle') return false;
    const key = event.key.toLowerCase();
    if (key === 'r') return rotateSelection(event.shiftKey ? 15 : 90);
    if (key === 'f' || key === 'g') return flipSelection(key);
    return false;
  }

  onContextMenu(world: Point): void {
    const ui = useUIStore.getState();
    const hit = this.pick(world);
    if (!hit) ui.clearSelection();
    else if (!ui.selectedIds.includes(hit.id)) ui.select([hit.id]);
  }

  touchAction(world: Point): 'draw' | 'tap' {
    // A finger drags what is already selected; anywhere else it moves the view.
    if (this.gripAt(world)) return 'draw';
    const hit = this.pick(world);
    const grabbed = hit && !hit.locked && !isBackground(hit) && useUIStore.getState().selectedIds.includes(hit.id);
    return grabbed ? 'draw' : 'tap';
  }

  cancel(): boolean {
    super.cancel();
    const { phase } = this;
    this.phase = { kind: 'idle' };
    this.hoverCursor = 'default';
    useUIStore.getState().setHovered(null);
    if (phase.kind === 'moving' || phase.kind === 'grip') {
      cancelChange();
      this.pruneSelection();
    }
    return phase.kind !== 'idle';
  }

  onLeave(): void {
    if (this.phase.kind === 'idle') useUIStore.getState().setHovered(null);
  }

  getPreview(): ToolPreview | null {
    if (this.phase.kind !== 'marquee') return null;
    return { type: 'marquee', start: this.downWorld, end: this.world, crossing: this.world.x < this.downWorld.x };
  }

  getReadout(): Readout | null {
    const { displayUnit } = useProjectStore.getState().project;
    const size = (value: number) => formatInUnit(value, displayUnit);
    const { elements } = activeFloor();

    if (this.phase.kind === 'moving') {
      const only = this.phase.ids.length === 1 ? elements[this.phase.ids[0]] : undefined;
      if (isOpening(only)) return this.openingReadout(only.id, elements);
      const { delta } = this.phase;
      if (!delta.x && !delta.y) return null;
      const fields: ReadoutField[] = [{ label: t('readout.moved'), value: size(vec.length(delta)) }];
      if (Math.abs(delta.x) > 1e-6 && Math.abs(delta.y) > 1e-6) {
        fields.push({ label: 'ΔX', value: size(delta.x) }, { label: 'ΔY', value: size(delta.y) });
      }
      return { at: this.world, fields };
    }

    if (this.phase.kind !== 'grip') return null;
    const el = elements[this.phase.id];
    if (!el) return null;
    if (el.type === 'wall' || el.type === 'archline') {
      const [from, to] = this.phase.handle.kind === 'start' ? [el.end, el.start] : [el.start, el.end];
      return {
        at: to,
        fields: [
          { label: t('readout.length'), value: size(vec.distance(from, to)) },
          { label: t('readout.angle'), value: `${lineAngle(from, to).toFixed(1)}°` },
        ],
      };
    }
    if (el.type === 'dimension') {
      return this.phase.handle.kind === 'offset'
        ? { at: this.world, fields: [{ label: t('readout.offset'), value: size(Math.abs(el.offset)) }] }
        : { at: this.world, fields: [{ label: t('readout.length'), value: size(vec.distance(el.start, el.end)) }] };
    }
    if (isOpening(el)) return this.openingReadout(el.id, elements);
    const box = getElementBox(el);
    if (!box) return null;
    if (this.phase.handle.kind === 'rotate') {
      return { at: this.world, fields: [{ label: t('readout.angle'), value: `${Math.round(box.rotation * 10) / 10}°` }] };
    }
    if (el.type === 'text') return { at: this.world, fields: [{ label: t('readout.size'), value: String(el.fontSize) }] };
    return {
      at: this.world,
      fields: [
        { label: t('readout.width'), value: size(box.width) },
        { label: t('readout.depth'), value: size(box.height) },
      ],
    };
  }

  // -----------------------------------------------------------------------
  // Picking
  // -----------------------------------------------------------------------

  private pick(world: Point): AnyElement | null {
    const hits = pickElements(activeFloor().elements, world, pixels(4));
    // Something already selected keeps the press, so it can be dragged from under others.
    const { selectedIds } = useUIStore.getState();
    const selected = hits.find((el) => selectedIds.includes(el.id) && !isBackground(el));
    return selected ?? hits[0] ?? null;
  }

  private gripAt(world: Point): { id: string; handle: Handle } | null {
    const { selectedIds } = useUIStore.getState();
    if (selectedIds.length !== 1) return null;
    const { elements } = activeFloor();
    const el = elements[selectedIds[0]];
    if (!el) return null;
    const box = getElementBox(el);
    // Leave the middle of small objects free for moving them.
    const inner = box ? Math.min(box.width, box.height) / 4 : Infinity;
    const handle = findHandle(getHandles(el, elements, pixelsPerMeter()), world, Math.min(pixels(HANDLE_REACH), Math.max(inner, pixels(4))));
    return handle && { id: el.id, handle };
  }

  private hover(world: Point): void {
    const grip = this.gripAt(world);
    const hit = grip ? null : pickElements(activeFloor().elements, world, pixels(4))[0] ?? null;
    useUIStore.getState().setHovered(hit && !isBackground(hit) ? hit.id : null);
    if (grip) this.hoverCursor = handleCursor(grip.handle);
    else this.hoverCursor = hit && !isBackground(hit) && !hit.locked ? 'move' : 'default';
  }

  private click(world: Point, hit: AnyElement | null, wasSelected: boolean, event: MouseEvent): void {
    const ui = useUIStore.getState();
    const repeated = this.lastClick !== null && vec.distance(this.lastClick, world) < pixels(DRAG_START_PIXELS);
    this.lastClick = world;
    if (!hit) {
      if (!event.shiftKey) ui.clearSelection();
      return;
    }
    if (event.shiftKey) {
      if (wasSelected) ui.select(ui.selectedIds.filter((id) => id !== hit.id));
      else ui.addToSelection(hit.id);
      return;
    }
    // Clicking the same spot again walks down through what is stacked there.
    const stack = pickElements(activeFloor().elements, world, pixels(4));
    if (repeated && wasSelected && ui.selectedIds.length === 1 && stack.length > 1 && event.detail < 2) {
      const next = (stack.findIndex((el) => el.id === hit.id) + 1) % stack.length;
      ui.select([stack[next].id]);
      return;
    }
    ui.select([hit.id]);
  }

  private selectInside(add: boolean): void {
    const ui = useUIStore.getState();
    const { elements } = activeFloor();
    const rect = rectBetween(this.downWorld, this.world);
    const crossing = this.world.x < this.downWorld.x;
    const inside = Object.values(elements)
      .filter((el) => el.visible && !el.locked && inRect(el, rect, crossing, elements))
      .map((el) => el.id);
    ui.select(add ? [...new Set([...ui.selectedIds, ...inside])] : inside);
  }

  /** Forget selected elements that no longer exist, such as canceled copies. */
  private pruneSelection(): void {
    const ui = useUIStore.getState();
    const { elements } = activeFloor();
    const kept = ui.selectedIds.filter((id) => elements[id]);
    if (kept.length !== ui.selectedIds.length) ui.select(kept);
  }

  // -----------------------------------------------------------------------
  // Dragging
  // -----------------------------------------------------------------------

  private startDrag(): void {
    if (this.phase.kind !== 'pressed') return;
    const { hit } = this.phase;
    const ui = useUIStore.getState();
    if (!hit || isBackground(hit) || hit.locked) {
      this.phase = { kind: 'marquee' };
      ui.setHovered(null);
      return;
    }
    beginChange();
    let ids = ui.selectedIds.includes(hit.id) ? ui.selectedIds : [hit.id];
    if (this.copying) {
      ids = duplicateElements(ids, { x: 0, y: 0 });
      ui.select(ids);
    }
    ui.setHovered(null);
    this.phase = { kind: 'moving', base: activeFloor().elements, ids, delta: { x: 0, y: 0 } };
  }

  private move(world: Point, event: MouseEvent): void {
    if (this.phase.kind !== 'moving') return;
    const { base, ids } = this.phase;
    const { index } = activeFloor();
    const snapping = useUIStore.getState().snapEnabled && !(event.altKey && !this.copying);
    const only = ids.length === 1 ? base[ids[0]] : undefined;

    let patches: Patches;
    this.snap = null;
    if (isOpening(only)) {
      patches = this.slideAlongWalls(only.id, world, base, snapping);
    } else {
      let delta = vec.sub(world, this.downWorld);
      if (event.shiftKey) delta = Math.abs(delta.x) > Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
      const axis = only?.type === 'wall' ? freeAxis(only, base) : null;
      if (axis) {
        const along = vec.dot(delta, axis);
        delta = vec.scale(axis, snapping ? roundTo(along, snapStep()) : along);
      }
      if (snapping) delta = this.snapDelta(delta, ids, base, axis);
      this.phase.delta = delta;
      patches = moveElements(base, ids, delta);
    }
    useProjectStore.getState().updateElements(index, patches, base);
  }

  /** Doors and windows follow the cursor along their wall, or over to another one. */
  private slideAlongWalls(id: string, world: Point, base: Elements, snapping: boolean): Patches {
    const el = base[id];
    if (!isOpening(el)) return {};
    const snap = snapping ? { step: snapStep(), reach: pixels(8) } : null;
    const wall = base[el.wallId] as Wall;
    const direction = vec.normalize(vec.sub(wall.end, wall.start));
    const hit = nearestPointOnSegment(world, wall);
    if (hit.distance > wall.thickness / 2 + pixels(40)) {
      const spot = findOpeningSpot(world, el, base, pixels(28), snap);
      if (spot && spot.wallId !== wall.id) return { [id]: { wallId: spot.wallId, position: spot.position } };
    }
    const grabbed = vec.dot(vec.sub(this.downWorld, openingCenter(el, base)!), direction);
    const along = vec.dot(vec.sub(world, wall.start), direction) - grabbed;
    const position = slideOpening(wall, el, along, base, snap);
    return position === null ? {} : { [id]: { position } };
  }

  private snapDelta(delta: Point, ids: string[], base: Elements, axis: Point | null): Point {
    const moving = new Set(ids);
    const chosen = ids.map((id) => base[id]).filter(Boolean);
    const only = chosen.length === 1 ? chosen[0] : null;
    const guides: Line[] = [];
    const locked = { x: false, y: false };
    let result = { ...delta };

    const box = only && only.type !== 'text' ? getElementBox(only) : null;
    if (box) {
      const wall = snapBoxToWalls({ ...box, center: vec.add(box.center, delta) }, base, pixels(8), moving);
      if (wall) {
        result = vec.add(result, wall.delta);
        guides.push(...wall.guides);
        // A turned box touches the wall at an angle, so nothing else may shift it.
        const square = box.rotation % 90 === 0;
        locked.x = !square || Math.abs(wall.delta.x) > 1e-9 || wall.guides.some((g) => Math.abs(g.start.x - g.end.x) < 1e-6);
        locked.y = !square || Math.abs(wall.delta.y) > 1e-9 || wall.guides.some((g) => Math.abs(g.start.y - g.end.y) < 1e-6);
      }
    }

    const rect = unionRects(chosen.map((el) => alignmentRect(el, base)));
    if (rect && !(locked.x && locked.y)) {
      const others = Object.values(base)
        .filter((el) => el.visible && !moving.has(el.id))
        .flatMap((el) => alignmentRect(el, base) ?? []);
      const moved = { ...rect, x: rect.x + result.x, y: rect.y + result.y };
      const aligned = alignRect(moved, others, pixels(6));
      const straight = axis && (Math.abs(axis.x) > 0.999 ? 'x' : Math.abs(axis.y) > 0.999 ? 'y' : null);
      for (const key of ['x', 'y'] as const) {
        if (locked[key] || (axis && straight !== key)) continue;
        if (aligned && Math.abs(aligned.delta[key]) > 1e-9) result[key] += aligned.delta[key];
        else if (!aligned?.guides.some((guide) => guide.start[key] === guide.end[key]) && !axis) {
          result[key] = roundTo(result[key], snapStep());
        }
      }
      if (aligned) {
        guides.push(...aligned.guides.filter((guide) => {
          const key = guide.start.x === guide.end.x ? 'x' : 'y';
          return !locked[key] && (!axis || straight === key);
        }));
      }
    }
    if (guides.length) this.snap = { point: this.world, kind: 'none', guides };
    return result;
  }

  private reshape(world: Point, event: MouseEvent): void {
    if (this.phase.kind !== 'grip') return;
    const { base, id, handle } = this.phase;
    const el = base[id];
    const { kind } = handle;
    let point = world;
    this.snap = null;

    if (kind === 'offset') {
      point = world;
    } else if (kind !== 'rotate') {
      // Keep the grip under the cursor where it was grabbed.
      const target = vec.add(world, vec.sub(handle.point, this.downWorld));
      const line = el.type === 'wall' || el.type === 'archline' || el.type === 'dimension' ? el : null;
      const exclude = new Set([id]);
      if (el.type === 'wall') {
        const corner = kind === 'start' ? el.start : el.end;
        for (const other of Object.values(base)) {
          if (other.type === 'wall' && (vec.distance(other.start, corner) < 0.02 || vec.distance(other.end, corner) < 0.02)) exclude.add(other.id);
        }
      }
      const resizing = getElementBox(el) !== null;
      this.snap = snapCursor(target, resizing ? { altKey: false } : event, {
        elements: withFloorBelow(base),
        exclude,
        corners: el.type !== 'wall',
        origin: line ? (kind === 'start' ? line.end : line.start) : undefined,
      });
      point = this.snap.point;
    }

    const patches = dragHandle(el, kind, {
      point,
      uniform: event.shiftKey,
      centered: event.altKey,
      angleStep: event.altKey || !useUIStore.getState().snapEnabled ? 0 : event.shiftKey ? 45 : 15,
    }, base);
    if (kind === 'offset') {
      const patch = patches[id] as { offset?: number };
      if (patch.offset !== undefined && !event.altKey) patch.offset = roundTo(patch.offset, snapStep());
    }
    // A wall may not shrink to nothing.
    const next = { ...el, ...patches[id] } as AnyElement;
    if (next.type === 'wall' && segmentLength(next) < 0.05) return;
    useProjectStore.getState().updateElements(activeFloor().index, patches, base);
  }

  private openingReadout(id: string, elements: Elements): Readout | null {
    const el = elements[id];
    if (!isOpening(el)) return null;
    const wall = elements[el.wallId];
    if (wall?.type !== 'wall') return null;
    const { displayUnit } = useProjectStore.getState().project;
    const gaps = openingGaps(wall, el, elements);
    return {
      at: this.world,
      fields: [
        { label: t('readout.width'), value: formatInUnit(el.width, displayUnit) },
        { label: t('readout.gaps'), value: `${formatInUnit(gaps.start, displayUnit)} | ${formatInUnit(gaps.end, displayUnit)}` },
      ],
    };
  }
}

/** Rooms fill the floor between everything else, so dragging on one draws a marquee. */
function isBackground(el: AnyElement): boolean {
  return el.type === 'room';
}

function rectBetween(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

/** Direction a connected wall can move in without bending its neighbors. */
function freeAxis(wall: Wall, elements: Elements): Point | null {
  const connected = Object.values(elements).some((el) => el.type === 'wall' && el.id !== wall.id && !el.locked && (
    nearestPointOnSegment(el.start, wall).distance < 0.02 || nearestPointOnSegment(el.end, wall).distance < 0.02));
  return connected ? vec.normalize(vec.perpendicular(vec.sub(wall.end, wall.start))) : null;
}

/** What an element lines up by: walls use their centerline, not their faces. */
function alignmentRect(el: AnyElement, elements: Elements): Rect | null {
  switch (el.type) {
    case 'wall':
      return rectBetween(el.start, el.end);
    case 'furniture':
    case 'shape':
    case 'stair':
    case 'text':
      return getElementBounds(el, elements);
    default:
      return null;
  }
}

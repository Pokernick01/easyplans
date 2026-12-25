import type { Point } from '@/types/geometry';
import type { AnyElement, Wall } from '@/types/elements';
import type { Elements, Patches } from '@/engine/geometry/floor-edits';
import { isOpening, moveElements } from '@/engine/geometry/floor-edits';
import { getBounds, getElementBounds, mirrorElements, rotateElements } from '@/engine/geometry/element-geometry';
import { slideOpening } from '@/engine/geometry/opening-placement';
import { segmentLength } from '@/engine/math/line';
import { cloneElements, useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { t } from '@/utils/i18n';

const PASTE_OFFSET = 0.5;

export function activeFloor(): { index: number; elements: Elements } {
  const { project } = useProjectStore.getState();
  return { index: project.activeFloorIndex, elements: project.floors[project.activeFloorIndex]?.elements ?? {} };
}

export function selectedElements(): AnyElement[] {
  const { elements } = activeFloor();
  return useUIStore.getState().selectedIds.flatMap((id) => elements[id] ?? []);
}

const editable = (list: AnyElement[]) => list.filter((el) => !el.locked);

function patch(patches: Patches): boolean {
  if (!Object.keys(patches).length) return false;
  useProjectStore.getState().updateElements(activeFloor().index, patches);
  return true;
}

// ---------------------------------------------------------------------------
// Copying
// ---------------------------------------------------------------------------

/** Elements to copy: walls bring the doors and windows on them. */
function withOpenings(ids: string[], elements: Elements): AnyElement[] {
  const chosen = new Set(ids);
  return Object.values(elements).filter((el) => chosen.has(el.id) || (isOpening(el) && chosen.has(el.wallId)));
}

/** Insert copies on the active floor, moved by an offset. Returns the new ids. */
function insertCopies(source: AnyElement[], offset: Point): string[] {
  const { index, elements } = activeFloor();
  const copies = cloneElements(source).map((el): AnyElement => ({ ...el, locked: false }));
  const pasted: Elements = Object.fromEntries(copies.map((el) => [el.id, el]));

  const kept: AnyElement[] = [];
  let skipped = 0;
  const known: Elements = { ...elements };
  for (const el of copies) {
    if (!isOpening(el) || pasted[el.wallId]) {
      kept.push(el);
      continue;
    }
    // A door copied on its own goes to the next free spot on the same wall.
    const wall = elements[el.wallId] as Wall | undefined;
    const position = wall?.type === 'wall'
      ? slideOpening(wall, el, el.position * segmentLength(wall) + el.width + 0.1, known, null)
      : null;
    if (position === null) {
      skipped++;
      continue;
    }
    const placed = { ...el, position };
    known[el.id] = placed;
    kept.push(placed);
  }
  if (skipped) useUIStore.getState().notify(t('notice.openingNeedsRoom'), 'error');
  if (!kept.length) return [];

  const free = Object.fromEntries(kept.map((el) => [el.id, el]));
  const patches = moveElements(free, kept.filter((el) => !isOpening(el)).map((el) => el.id), offset);
  const moved = kept.map((el) => {
    if (el.type === 'room') {
      return {
        ...el,
        wallIds: el.wallIds.filter((id) => free[id]),
        polygon: el.polygon.map((point) => ({ x: point.x + offset.x, y: point.y + offset.y })),
      };
    }
    return { ...el, ...patches[el.id] } as AnyElement;
  });
  useProjectStore.getState().insertElements(index, moved);
  return moved.map((el) => el.id);
}

/** Copy elements in place on the active floor. Returns the ids of the copies. */
export function duplicateElements(ids: string[], offset: Point): string[] {
  const source = withOpenings(ids, activeFloor().elements);
  return source.length ? insertCopies(source, offset) : [];
}

export function duplicateSelection(): void {
  const copies = duplicateElements(useUIStore.getState().selectedIds, { x: PASTE_OFFSET, y: PASTE_OFFSET });
  if (copies.length) useUIStore.getState().select(copies);
}

let pasteCount = 0;

export function copySelection(): boolean {
  const source = withOpenings(useUIStore.getState().selectedIds, activeFloor().elements);
  if (!source.length) return false;
  pasteCount = 0;
  useUIStore.getState().setClipboard(JSON.stringify(source));
  return true;
}

export function cutSelection(): void {
  if (!copySelection()) return;
  // The original is leaving, so the first paste goes back where it was.
  pasteCount = -1;
  deleteSelection();
}

/** Paste next to the original, or centered on a point. */
export function paste(at?: Point): void {
  const { clipboard, select, setTool } = useUIStore.getState();
  if (!clipboard) return;
  const source = JSON.parse(clipboard) as AnyElement[];
  const bounds = getBounds(source, Object.fromEntries(source.map((el) => [el.id, el])));
  pasteCount += 1;
  const offset = at && bounds
    ? { x: at.x - bounds.x - bounds.width / 2, y: at.y - bounds.y - bounds.height / 2 }
    : { x: PASTE_OFFSET * pasteCount, y: PASTE_OFFSET * pasteCount };
  const copies = insertCopies(source, offset);
  if (!copies.length) return;
  setTool('select');
  select(copies);
}

// ---------------------------------------------------------------------------
// Selecting and deleting
// ---------------------------------------------------------------------------

export function selectAll(): void {
  const ui = useUIStore.getState();
  ui.setTool('select');
  ui.select(Object.values(activeFloor().elements).filter((el) => el.visible && !el.locked).map((el) => el.id));
}

/** Select everything of the same kind as the current selection. */
export function selectSimilar(): void {
  const kinds = new Set(selectedElements().map(kindOf));
  if (!kinds.size) return;
  useUIStore.getState().select(
    Object.values(activeFloor().elements).filter((el) => el.visible && !el.locked && kinds.has(kindOf(el))).map((el) => el.id),
  );
}

function kindOf(el: AnyElement): string {
  return el.type === 'furniture' ? `furniture:${el.stampId}` : el.type;
}

export function deleteSelection(): void {
  const selection = selectedElements();
  const targets = editable(selection);
  const ui = useUIStore.getState();
  if (targets.length < selection.length) ui.notify(t('notice.lockedKept'));
  if (!targets.length) return;
  useProjectStore.getState().removeElements(activeFloor().index, targets.map((el) => el.id));
  ui.select(selection.filter((el) => el.locked).map((el) => el.id));
}

// ---------------------------------------------------------------------------
// Transforming
// ---------------------------------------------------------------------------

export function moveSelection(dx: number, dy: number): void {
  const { index } = activeFloor();
  const ids = editable(selectedElements()).map((el) => el.id);
  if (ids.length) useProjectStore.getState().moveElements(index, ids, dx, dy);
}

const centerOf = (list: AnyElement[], elements: Elements): Point | null => {
  const bounds = getBounds(list, elements);
  return bounds && { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
};

/** What can turn or be mirrored: not doors and windows, nor rooms that are held by their walls. */
function turnable(): AnyElement[] {
  const { elements } = activeFloor();
  return editable(selectedElements())
    .filter((el) => !isOpening(el) && (el.type !== 'room' || !el.wallIds.some((id) => elements[id])));
}

export const canTurn = (): boolean => turnable().length > 0;

/** Turn the selection around its center. Returns false when nothing in it can turn. */
export function rotateSelection(degrees: number): boolean {
  const { elements } = activeFloor();
  const loose = turnable();
  const center = centerOf(loose, elements);
  return center !== null && patch(rotateElements(loose, center, degrees));
}

export function mirrorSelection(axis: 'x' | 'y'): boolean {
  const { elements } = activeFloor();
  const loose = turnable();
  const center = centerOf(loose, elements);
  return center !== null && patch(mirrorElements(loose, center, axis, elements));
}

/** F and G: flip a door's side or hinge, or mirror anything else in its own frame. */
export function flipSelection(key: 'f' | 'g'): boolean {
  const list = editable(selectedElements());
  const patches: Patches = {};
  for (const el of list) {
    if (el.type === 'door') {
      patches[el.id] = key === 'f'
        ? { swing: el.swing === 'left' ? 'right' : 'left' }
        : { hinge: el.hinge === 'end' ? 'start' : 'end' };
    } else if (el.type === 'stair') {
      patches[el.id] = key === 'f' ? { flipH: !el.flipH } : { flipV: !el.flipV };
    } else if (el.type === 'furniture' && key === 'f') {
      patches[el.id] = { flipped: !el.flipped };
    }
  }
  return patch(patches);
}

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

const arrangeable = (list: AnyElement[]) => editable(list).filter((el) => !isOpening(el) && el.type !== 'room');

export function canArrange(count: number): boolean {
  return arrangeable(selectedElements()).length >= count;
}

function arrange(moves: Array<{ el: AnyElement; delta: Point }>): void {
  const { elements } = activeFloor();
  const chosen = new Set(moves.map(({ el }) => el.id));
  const patches: Patches = {};
  for (const { el, delta } of moves) {
    if (Math.abs(delta.x) < 1e-9 && Math.abs(delta.y) < 1e-9) continue;
    for (const [id, change] of Object.entries(moveElements(elements, [el.id], delta))) {
      // Connected walls may stretch, but never override another aligned element.
      if (id === el.id || !chosen.has(id)) patches[id] = { ...patches[id], ...change } as Partial<AnyElement>;
    }
  }
  patch(patches);
}

export function alignSelection(edge: AlignEdge): void {
  const { elements } = activeFloor();
  const list = arrangeable(selectedElements());
  const all = getBounds(list, elements);
  if (!all || list.length < 2) return;
  arrange(list.map((el) => {
    const box = getElementBounds(el, elements)!;
    const delta = { x: 0, y: 0 };
    if (edge === 'left') delta.x = all.x - box.x;
    else if (edge === 'right') delta.x = all.x + all.width - box.x - box.width;
    else if (edge === 'center') delta.x = all.x + all.width / 2 - box.x - box.width / 2;
    else if (edge === 'top') delta.y = all.y - box.y;
    else if (edge === 'bottom') delta.y = all.y + all.height - box.y - box.height;
    else delta.y = all.y + all.height / 2 - box.y - box.height / 2;
    return { el, delta };
  }));
}

/** Leave equal gaps between elements, keeping the outer two in place. */
export function distributeSelection(axis: 'x' | 'y'): void {
  const { elements } = activeFloor();
  const size = axis === 'x' ? 'width' : 'height';
  const list = arrangeable(selectedElements())
    .map((el) => ({ el, box: getElementBounds(el, elements)! }))
    .sort((a, b) => a.box[axis] + a.box[size] / 2 - b.box[axis] - b.box[size] / 2);
  if (list.length < 3) return;
  const first = list[0].box;
  const last = list[list.length - 1].box;
  const taken = list.reduce((sum, { box }) => sum + box[size], 0);
  const gap = (last[axis] + last[size] - first[axis] - taken) / (list.length - 1);
  let at = first[axis];
  arrange(list.map(({ el, box }) => {
    const shift = at - box[axis];
    at += box[size] + gap;
    return { el, delta: axis === 'x' ? { x: shift, y: 0 } : { x: 0, y: shift } };
  }));
}

// ---------------------------------------------------------------------------
// Visibility, locking, order
// ---------------------------------------------------------------------------

export function toggleLockSelection(): void {
  const list = selectedElements();
  const locked = list.some((el) => !el.locked);
  patch(Object.fromEntries(list.map((el) => [el.id, { locked }])));
}

export function hideSelection(): void {
  const list = selectedElements();
  if (!patch(Object.fromEntries(list.map((el) => [el.id, { visible: false }])))) return;
  const ui = useUIStore.getState();
  ui.clearSelection();
  ui.notify(t('notice.hidden'), 'info', { label: t('command.showAll'), run: showAll });
}

export function showAll(): void {
  patch(Object.fromEntries(
    Object.values(activeFloor().elements).filter((el) => !el.visible).map((el) => [el.id, { visible: true }]),
  ));
}

export function unlockAll(): void {
  patch(Object.fromEntries(
    Object.values(activeFloor().elements).filter((el) => el.locked).map((el) => [el.id, { locked: false }]),
  ));
}

export function reorderSelection(to: 'front' | 'back'): void {
  useProjectStore.getState().reorderElements(activeFloor().index, useUIStore.getState().selectedIds, to);
}

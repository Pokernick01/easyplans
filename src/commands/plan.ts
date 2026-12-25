import type { DimensionLine, Wall } from '@/types/elements';
import type { Point, Rect } from '@/types/geometry';
import { getBounds } from '@/engine/geometry/element-geometry';
import { findRoomOutlines, wallsOf } from '@/engine/geometry/room-sync';
import { exteriorDimensions } from '@/engine/geometry/auto-dimension';
import { asOneChange } from '@/store/history';
import { floorBelow } from '@/store/floor-below';
import { cloneElements, useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { newRoom, roomCovering } from '@/tools/room-tool';
import { MIN_ROOM_AREA } from '@/utils/constants';
import { t } from '@/utils/i18n';
import { activeFloor, selectedElements } from './edit';

/** Zoom so the whole floor is visible. */
export function zoomToFit(): void {
  const { elements } = activeFloor();
  const visible = Object.values(elements).filter((el) => el.visible);
  const ui = useUIStore.getState();
  const bounds = getBounds(visible, elements);
  if (bounds) ui.fitRect(bounds);
  else {
    ui.setZoom(1);
    ui.setPan({ x: 0, y: 0 });
  }
}

export function zoomToSelection(): void {
  const bounds: Rect | null = getBounds(selectedElements(), activeFloor().elements);
  if (bounds) useUIStore.getState().fitRect(bounds, 8);
}

/** Create a room in every enclosed area that does not have one yet. */
export function detectAllRooms(): void {
  const { index, elements } = activeFloor();
  const store = useProjectStore.getState();
  const ui = useUIStore.getState();
  const missing = findRoomOutlines(wallsOf(elements), store.project.areaBasis ?? 'centerline')
    .filter((outline) => outline.area >= MIN_ROOM_AREA && !roomCovering(outline, elements));
  if (!missing.length) {
    const any = Object.values(elements).some((el) => el.type === 'room');
    ui.notify(t(any ? 'notice.roomsComplete' : 'hint.roomNeedsWalls'));
    return;
  }
  const ids = asOneChange(() => missing.map((outline) => store.addRoom(newRoom(outline, index))));
  ui.select(ids);
  ui.notify(`${t('notice.roomsAdded')}: ${ids.length}`, 'success');
}

const sameSpan = (a: { start: Point; end: Point }, b: { start: Point; end: Point }) => {
  const near = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02;
  return (near(a.start, b.start) && near(a.end, b.end)) || (near(a.start, b.end) && near(a.end, b.start));
};

/** Repeat the walls of the floor below on this one, skipping any already here. */
export function copyWallsBelow(): void {
  const { index, elements } = activeFloor();
  const ui = useUIStore.getState();
  const here = wallsOf(elements);
  const walls = wallsOf(floorBelow() ?? {}).filter((wall) => !here.some((existing) => sameSpan(existing, wall)));
  if (!walls.length) {
    ui.notify(t('notice.noWallsBelow'));
    return;
  }
  const copies = cloneElements(walls.map((wall) => ({ ...wall, openings: [], locked: false })));
  useProjectStore.getState().insertElements(index, copies);
  ui.select(copies.map((wall) => wall.id));
  ui.notify(`${t('notice.wallsCopied')}: ${copies.length}`, 'success');
}

/** Dimension the outside of the building, replacing the ones added this way before. */
export function dimensionExterior(): void {
  const { index, elements } = activeFloor();
  const ui = useUIStore.getState();
  const walls: Wall[] = wallsOf(elements).filter((wall) => wall.visible);
  const dimensions = exteriorDimensions(walls, Object.values(elements).filter((el) => el.type === 'door' || el.type === 'window'));
  if (!dimensions.length) {
    ui.notify(t('hint.drawWallsFirst'));
    return;
  }
  asOneChange(() => {
    const store = useProjectStore.getState();
    const all = Object.values(elements).filter((el): el is DimensionLine => el.type === 'dimension');
    store.removeElements(index, all.filter((dim) => dim.auto && !dim.locked).map((dim) => dim.id));
    const manual = all.filter((dim) => !dim.auto);
    for (const dim of dimensions) {
      if (manual.some((existing) => sameSpan(existing, dim))) continue;
      store.addDimension({ ...dim, floorIndex: index, locked: false, visible: true, auto: true });
    }
  });
  if (!ui.showDimensions) ui.toggleDimensions();
  ui.notify(t('notice.dimensionsAdded'), 'success');
}

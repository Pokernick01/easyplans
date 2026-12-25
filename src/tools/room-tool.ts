import type { Point } from '@/types/geometry';
import type { Room } from '@/types/elements';
import { BaseTool } from './base-tool';
import type { ToolPreview } from './base-tool';
import { activeFloor, activeWalls } from './tool-context';
import { findRoomAt, interiorPoint } from '@/engine/geometry/room-sync';
import type { RoomOutline } from '@/engine/geometry/room-sync';
import { pointInPolygon } from '@/engine/math/polygon';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { MIN_ROOM_AREA } from '@/utils/constants';
import { t } from '@/utils/i18n';

/** Fields a new room starts with, on top of its outline. */
export function newRoom(outline: RoomOutline, floorIndex: number): Omit<Room, 'id' | 'type'> {
  return {
    ...outline,
    floorIndex,
    locked: false,
    visible: true,
    label: t('room.default'),
    color: 'rgba(135,206,235,0.3)',
    fillPattern: 'solid',
  };
}

/** The room already covering an outline, if there is one. */
export function roomCovering(outline: RoomOutline, elements = activeFloor().elements): Room | undefined {
  const center = interiorPoint(outline.polygon);
  return Object.values(elements).find((el): el is Room => el.type === 'room' &&
    (pointInPolygon(center, el.polygon) && pointInPolygon(interiorPoint(el.polygon), outline.polygon)));
}

/** Names enclosed areas: point at one to see its outline, click to create the room. */
export class RoomTool extends BaseTool {
  readonly name = 'room';

  private outline: RoomOutline | null = null;

  onMouseMove(world: Point): void {
    this.outline = this.find(world);
  }

  onMouseDown(world: Point): void {
    this.outline = this.find(world);
    const ui = useUIStore.getState();
    if (!this.outline) {
      ui.notify(t('hint.roomNeedsWalls'));
      return;
    }
    const { index, elements } = activeFloor();
    const existing = roomCovering(this.outline, elements);
    const id = existing?.id ?? useProjectStore.getState().addRoom(newRoom(this.outline, index));
    ui.select([id]);
    ui.setEditing(id, !existing);
  }

  onLeave(): void {
    super.onLeave();
    this.outline = null;
  }

  cancel(): boolean {
    super.cancel();
    this.outline = null;
    return false;
  }

  getPreview(): ToolPreview | null {
    if (!this.outline) return null;
    return {
      type: 'room',
      polygon: this.outline.polygon,
      area: this.outline.area,
      taken: roomCovering(this.outline) !== undefined,
    };
  }

  private find(world: Point): RoomOutline | null {
    const basis = useProjectStore.getState().project.areaBasis ?? 'centerline';
    const outline = findRoomAt(world, activeWalls(), basis);
    return outline && outline.area >= MIN_ROOM_AREA ? outline : null;
  }
}

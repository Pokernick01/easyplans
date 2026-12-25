import { findRoomAt, wallsOf } from '@/engine/geometry/room-sync';
import { samplePlan } from '@/library/sample-plan';
import { asOneChange } from '@/store/history';
import { useProjectStore } from '@/store/project-store';
import { newRoom } from '@/tools/room-tool';
import { t } from '@/utils/i18n';
import { activeFloor } from './edit';
import { zoomToFit } from './plan';

/** Put the sample house on the current floor, as one undo step. */
export function openSamplePlan(): void {
  const { index } = activeFloor();
  const store = useProjectStore.getState();
  const { elements, rooms } = samplePlan();
  asOneChange(() => {
    store.insertElements(index, elements);
    const walls = wallsOf(activeFloor().elements);
    for (const { name, at, color } of rooms) {
      const outline = findRoomAt(at, walls, store.project.areaBasis ?? 'centerline');
      if (outline) store.addRoom({ ...newRoom(outline, index), label: t(name), color });
    }
  });
  zoomToFit();
}

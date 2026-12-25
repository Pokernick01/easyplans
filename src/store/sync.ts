import { isChanging } from './history';
import { useProjectStore } from './project-store';
import { useUIStore } from './ui-store';
import { toolManager } from '@/tools/tool-manager';

/** Keep the selection and the active tool valid as the project changes underneath them. */
export function startStoreSync(): () => void {
  return useProjectStore.subscribe(({ project }, previous) => {
    if (project === previous.project) return;
    const ui = useUIStore.getState();
    const moved = project.id !== previous.project.id || project.activeFloorIndex !== previous.project.activeFloorIndex;
    if (moved && !isChanging()) toolManager.cancel();
    const elements = project.floors[project.activeFloorIndex]?.elements ?? {};
    const selectedIds = ui.selectedIds.filter((id) => elements[id]);
    if (selectedIds.length !== ui.selectedIds.length) ui.select(selectedIds);
    if (ui.editingId && !elements[ui.editingId]) ui.setEditing(null);
  });
}

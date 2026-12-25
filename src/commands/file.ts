import type { Project } from '@/types/project';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { downloadBlob, hasContent, parseProject, PROJECT_EXTENSION, toFileName } from '@/store/project-file';
import { t } from '@/utils/i18n';
import { zoomToFit } from './plan';

const FILE_TYPES = [{ description: 'EasyPlans', accept: { 'application/json': [PROJECT_EXTENSION, '.json'] } }];

interface FilePickers {
  showOpenFilePicker?: (options: unknown) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle>;
}
const pickers = () => window as unknown as FilePickers;

/** File on disk that "Save" writes to, where the browser allows it. */
let handle: FileSystemFileHandle | null = null;
/** Project as last written to or read from a file. */
let onDisk: Project | null = null;
let saving = false;

const wasCanceled = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

export function hasUnsavedChanges(): boolean {
  const { project } = useProjectStore.getState();
  return project !== onDisk && hasContent(project);
}

function show(project: Project, file: FileSystemFileHandle | null): void {
  useProjectStore.getState().loadProject(project);
  onDisk = useProjectStore.getState().project;
  handle = file;
  useUIStore.getState().clearSelection();
  zoomToFit();
}

/** Offer to save before the current plan is replaced. Returns false to stay. */
async function readyToReplace(): Promise<boolean> {
  if (!hasUnsavedChanges()) return true;
  const answer = await useUIStore.getState().confirm({
    title: t('confirm.replace'),
    message: t('confirm.unsaved'),
    confirmLabel: t('confirm.discard'),
    otherLabel: t('confirm.saveFirst'),
    danger: true,
  });
  if (answer === 'other') return saveProject();
  return answer === 'confirm';
}

export async function newProject(): Promise<void> {
  if (!await readyToReplace()) return;
  useProjectStore.getState().newProject();
  handle = null;
  onDisk = useProjectStore.getState().project;
  useUIStore.getState().clearSelection();
  zoomToFit();
}

/** Open a project file that was dropped on the window or chosen in a dialog. */
export async function openFile(file: File, source: FileSystemFileHandle | null = null): Promise<void> {
  const project = parseProject(await file.text());
  if (!project) {
    useUIStore.getState().notify(`${t('notice.notAProject')} ${file.name}`, 'error');
    return;
  }
  if (await readyToReplace()) show(project, source);
}

export async function openProject(): Promise<void> {
  const { showOpenFilePicker } = pickers();
  if (showOpenFilePicker) {
    try {
      const [picked] = await showOpenFilePicker.call(window, { types: FILE_TYPES, multiple: false });
      await openFile(await picked.getFile(), picked);
      return;
    } catch (error) {
      if (wasCanceled(error)) return;
      console.warn('Falling back to a file input:', error);
    }
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = `${PROJECT_EXTENSION},.json`;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void openFile(file);
  });
  input.click();
}

async function write(file: FileSystemFileHandle, text: string): Promise<void> {
  const stream = await file.createWritable();
  await stream.write(text);
  await stream.close();
}

/** Save to a file. Returns false when the user canceled or it failed. */
export async function saveProject(chooseFile = false): Promise<boolean> {
  if (saving) return false;
  saving = true;
  const { project, getProjectJSON } = useProjectStore.getState();
  const { notify } = useUIStore.getState();
  const text = getProjectJSON();
  const suggestedName = `${toFileName(project.name)}${PROJECT_EXTENSION}`;
  const { showSaveFilePicker } = pickers();
  try {
    let target = chooseFile ? null : handle;
    if (target) {
      try {
        await write(target, text);
      } catch (error) {
        // The file was moved or access was withdrawn: ask where to save.
        console.warn('Could not write to the current file:', error);
        target = null;
      }
    }
    if (!target && showSaveFilePicker) {
      target = await showSaveFilePicker.call(window, { suggestedName, types: FILE_TYPES });
      await write(target, text);
    }
    if (target) handle = target;
    else downloadBlob(new Blob([text], { type: 'application/json' }), suggestedName);
    onDisk = project;
    notify(`${t('notice.saved')} ${target?.name ?? suggestedName}`, 'success');
    return true;
  } catch (error) {
    if (wasCanceled(error)) return false;
    console.warn('Save failed:', error);
    notify(t('notice.saveFailed'), 'error');
    return false;
  } finally {
    saving = false;
  }
}

export async function clearCanvas(): Promise<void> {
  if (!hasContent(useProjectStore.getState().project)) return;
  const ui = useUIStore.getState();
  const answer = await ui.confirm({
    title: t('ui.clearCanvas'), message: t('confirm.clearCanvas'), confirmLabel: t('ui.clearCanvas'), danger: true,
  });
  if (answer !== 'confirm') return;
  useProjectStore.getState().clearCanvas();
  ui.clearSelection();
}

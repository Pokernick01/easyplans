import type { Project } from '@/types/project';
import { useProjectStore } from './project-store';
import { useUIStore } from './ui-store';
import { parseProject } from './project-file';
import { t } from '@/utils/i18n';

const KEY = 'easyplans-project';
const UNREADABLE_KEY = 'easyplans-project-unreadable';
const DELAY = 800;

/** Load the plan kept in this browser, if there is one. */
export function restoreAutosave(): void {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (!text) return;
  const project = parseProject(text);
  if (project) {
    useProjectStore.getState().loadProject(project);
    return;
  }
  // Set the copy aside instead of letting the next autosave overwrite it.
  try {
    localStorage.setItem(UNREADABLE_KEY, text);
  } catch {
    // No room for a second copy; the message below still tells the user.
  }
  useUIStore.getState().notify(t('notice.autosaveUnreadable'), 'error');
}

/** Keep the plan in this browser as it changes. Returns a function that stops it. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saved: Project = useProjectStore.getState().project;

  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    const { project, getProjectJSON } = useProjectStore.getState();
    if (project === saved) return;
    const ui = useUIStore.getState();
    try {
      localStorage.setItem(KEY, getProjectJSON());
      saved = project;
      ui.setSaveStatus('saved');
    } catch (error) {
      console.warn('Autosave failed:', error);
      if (ui.saveStatus !== 'failed') ui.notify(t('notice.autosaveFailed'), 'error');
      ui.setSaveStatus('failed');
    }
  };

  const unsubscribe = useProjectStore.subscribe(({ project }) => {
    if (project === saved) return;
    if (useUIStore.getState().saveStatus === 'saved') useUIStore.getState().setSaveStatus('saving');
    clearTimeout(timer);
    timer = setTimeout(save, DELAY);
  });

  // Closing the tab must not lose the last moments of work.
  const saveWhenHidden = () => {
    if (document.visibilityState === 'hidden') save();
  };
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', saveWhenHidden);
  return () => {
    save();
    unsubscribe();
    window.removeEventListener('pagehide', save);
    document.removeEventListener('visibilitychange', saveWhenHidden);
  };
}

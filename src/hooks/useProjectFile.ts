import { useCallback } from 'react';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { t } from '@/utils/i18n';
import type { Project } from '@/types/project';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LOCAL_STORAGE_KEY = 'easyplans-autosave';
const FILE_EXTENSION = '.easyplan';

// Module-level file handle for "Save" (write to same file without picker)
let currentFile: { documentVersion: number; projectId: string; handle: FileSystemFileHandle } | null = null;
let documentVersion = 0;
let saveInProgress = false;

function isCurrentDocument(version: number, id: string): boolean {
  return documentVersion === version && useProjectStore.getState().project.id === id;
}

function openDocument(data: Project, handle: FileSystemFileHandle | null): void {
  useProjectStore.getState().loadProject(data);
  documentVersion += 1;
  currentFile = handle ? { documentVersion, projectId: data.id, handle } : null;
  useUIStore.getState().clearSelection();
}

/** Check if the File System Access API is available */
function hasFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
}

// ---------------------------------------------------------------------------
// Security: strip __proto__ and constructor keys to prevent prototype pollution
// ---------------------------------------------------------------------------

function sanitizeJSON(text: string): unknown {
  return JSON.parse(text, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined; // strip dangerous keys
    }
    return value;
  });
}

/** Validate that a parsed object looks like a valid Project. */
function isValidProject(data: unknown): data is Project {
  if (data == null || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    Array.isArray(obj.floors) &&
    obj.floors.every(
      (f: unknown) =>
        f != null &&
        typeof f === 'object' &&
        typeof (f as Record<string, unknown>).elements === 'object',
    )
  );
}

/** Return true if the project contains at least one drawn element. */
function hasProjectContent(project: Project): boolean {
  return project.floors.some((floor) => Object.keys(floor.elements).length > 0);
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Hook providing project file I/O operations:
 * - loadProject: open a file picker and load a project JSON file
 * - saveProject: serialize the current project and trigger a file download
 * - autoSave: persist the current project to localStorage
 * - autoLoad: restore a project from localStorage (returns null if none)
 */
export function useProjectFile() {
  // -----------------------------------------------------------------------
  // Load project from file picker
  // -----------------------------------------------------------------------

  const loadProject = useCallback(async (): Promise<void> => {
    const version = documentVersion;
    const projectId = useProjectStore.getState().project.id;
    // Try File System Access API first (Chrome/Edge)
    if (hasFileSystemAccess()) {
      try {
        const [handle] = await (window as unknown as { showOpenFilePicker: (opts: unknown) => Promise<FileSystemFileHandle[]> }).showOpenFilePicker({
          types: [{
            description: 'EasyPlans Project',
            accept: { 'application/json': [FILE_EXTENSION, '.json'] },
          }],
          multiple: false,
        });
        const file = await handle.getFile();
        const text = await file.text();
        const data = sanitizeJSON(text);
        if (!isValidProject(data)) {
          console.error('Invalid project file: missing required fields.');
          return;
        }
        if (isCurrentDocument(version, projectId)) openDocument(data, handle);
        return;
      } catch (err) {
        // User cancelled or API error — fall through to legacy
        if ((err as Error).name === 'AbortError') return;
        console.warn('File System Access API failed, falling back to legacy:', err);
      }
    }

    // Legacy fallback
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${FILE_EXTENSION},.json`;
    input.style.display = 'none';

    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = reader.result as string;
          const data = sanitizeJSON(text);

          if (!isValidProject(data)) {
            console.error('Invalid project file: missing required fields.');
            return;
          }

          if (isCurrentDocument(version, projectId)) openDocument(data, null);
        } catch (err) {
          console.error('Failed to parse project file:', err);
        }
      };
      reader.readAsText(file);
    });

    document.body.appendChild(input);
    input.click();
    document.body.removeChild(input);
  }, []);

  // -----------------------------------------------------------------------
  // Save project to file download
  // -----------------------------------------------------------------------

  /** Write JSON content to a FileSystemFileHandle */
  const writeToHandle = useCallback(async (handle: FileSystemFileHandle, json: string): Promise<void> => {
    const writable = await handle.createWritable();
    await writable.write(json);
    await writable.close();
  }, []);

  /** Open the native file picker and return the chosen handle (or null). */
  const pickSaveFile = useCallback(async (defaultName: string): Promise<FileSystemFileHandle | null> => {
    if (!hasFileSystemAccess()) return null;
    try {
      const handle = await (window as unknown as { showSaveFilePicker: (opts: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker({
        suggestedName: `${defaultName}${FILE_EXTENSION}`,
        types: [{
          description: 'EasyPlans Project',
          accept: { 'application/json': [FILE_EXTENSION] },
        }],
      });
      return handle;
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.warn('showSaveFilePicker failed:', err);
      }
      return null;
    }
  }, []);

  /** Legacy save: prompt + download */
  const legacySave = useCallback((json: string, defaultName: string): boolean => {
    const userInput = window.prompt(t('ui.saveAs'), defaultName);
    if (userInput === null) return false;
    const safeName = userInput.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_').slice(0, 200) || defaultName;

    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}${FILE_EXTENSION}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  }, []);

  const saveProject = useCallback(async (): Promise<boolean> => {
    if (saveInProgress) return false;
    saveInProgress = true;
    const state = useProjectStore.getState();
    const { id, name } = state.project;
    const version = documentVersion;
    const json = state.getProjectJSON();
    const defaultName = name.replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_').slice(0, 200) || 'project';

    try {
      const target = currentFile;
      if (target?.documentVersion === version && target.projectId === id) {
        try {
          await writeToHandle(target.handle, json);
          return isCurrentDocument(version, id);
        } catch (err) {
          console.warn('Failed to write to existing handle, falling back to picker:', err);
          if (!isCurrentDocument(version, id)) return false;
          currentFile = null;
        }
      }

      if (!hasFileSystemAccess()) return legacySave(json, defaultName);

      const handle = await pickSaveFile(defaultName);
      if (!handle || !isCurrentDocument(version, id)) return false;
      try {
        await writeToHandle(handle, json);
        if (!isCurrentDocument(version, id)) return false;
        currentFile = { documentVersion: version, projectId: id, handle };
        return true;
      } catch (err) {
        console.warn('Failed to save to selected file handle:', err);
        return false;
      }
    } finally {
      saveInProgress = false;
    }
  }, [writeToHandle, pickSaveFile, legacySave]);

  const createNewProjectWithPrompt = useCallback(async (): Promise<void> => {
    const project = useProjectStore.getState().project;
    if (hasProjectContent(project)) {
      const wantsToSave = window.confirm(t('confirm.newProject.saveBefore'));
      if (wantsToSave) {
        const saved = await saveProject();
        if (!saved) return;
      } else {
        const discard = window.confirm(t('confirm.newProject.discardChanges'));
        if (!discard) return;
      }
    }

    useProjectStore.getState().newProject();
    documentVersion += 1;
    currentFile = null;
    const ui = useUIStore.getState();
    ui.clearSelection();
    ui.markDirty();
  }, [saveProject]);

  const clearCanvasWithConfirm = useCallback((): void => {
    const project = useProjectStore.getState().project;
    if (!hasProjectContent(project)) return;

    const confirmed = window.confirm(t('confirm.clearCanvas'));
    if (!confirmed) return;

    useProjectStore.getState().clearCanvas();
    const ui = useUIStore.getState();
    ui.clearSelection();
    ui.markDirty();
  }, []);

  // -----------------------------------------------------------------------
  // Auto-save to localStorage
  // -----------------------------------------------------------------------

  const autoSave = useCallback((): void => {
    try {
      const json = useProjectStore.getState().getProjectJSON();
      localStorage.setItem(LOCAL_STORAGE_KEY, json);
    } catch (err) {
      console.error('Auto-save failed:', err);
    }
  }, []);

  // -----------------------------------------------------------------------
  // Auto-load from localStorage
  // -----------------------------------------------------------------------

  const autoLoad = useCallback((): Project | null => {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return null;

      const data = sanitizeJSON(raw);

      if (!isValidProject(data)) {
        return null;
      }

      return data;
    } catch {
      return null;
    }
  }, []);

  return {
    loadProject,
    saveProject,
    autoSave,
    autoLoad,
    createNewProjectWithPrompt,
    clearCanvasWithConfirm,
  };
}

import type { Project } from '@/types/project';
import { useProjectStore } from './project-store';

/**
 * Undo grouping. zundo records one step per store write, so an action that
 * writes several times (or a drag that writes on every pointer move) has to be
 * folded into a single step by hand.
 */

const HISTORY_LIMIT = 100;

let depth = 0;
let before: Project | null = null;

const history = () => useProjectStore.temporal.getState();

function pushStep(project: Project): void {
  useProjectStore.temporal.setState((state) => ({
    pastStates: [...state.pastStates, { project }].slice(-HISTORY_LIMIT),
    futureStates: [],
  }));
}

/** Start folding changes. Calls nest; only the outermost pair creates a step. */
export function beginChange(): void {
  if (depth === 0) {
    before = useProjectStore.getState().project;
    history().pause();
  }
  depth++;
}

/** Finish folding and record one undo step if anything changed. */
export function commitChange(): void {
  if (depth === 0) return;
  depth--;
  if (depth > 0) return;
  history().resume();
  const start = before;
  before = null;
  if (start && useProjectStore.getState().project !== start) pushStep(start);
}

/** Abandon the open change and put the project back as it was. */
export function cancelChange(): void {
  if (depth === 0) return;
  const start = before;
  if (start) useProjectStore.setState({ project: start });
  depth = 0;
  before = null;
  history().resume();
}

export function isChanging(): boolean {
  return depth > 0;
}

/** Run several store writes as one undo step. */
export function asOneChange<T>(run: () => T): T {
  beginChange();
  try {
    const result = run();
    commitChange();
    return result;
  } catch (error) {
    cancelChange();
    throw error;
  }
}

/** Change the project as part of the step before it, without recording a new one. */
export function amendChange(run: () => void): void {
  if (isChanging()) {
    run();
    return;
  }
  history().pause();
  try {
    run();
  } finally {
    history().resume();
  }
}

export function undo(): boolean {
  if (isChanging()) {
    cancelChange();
    return true;
  }
  if (!history().pastStates.length) return false;
  history().undo();
  return true;
}

export function redo(): boolean {
  if (isChanging() || !history().futureStates.length) return false;
  history().redo();
  return true;
}

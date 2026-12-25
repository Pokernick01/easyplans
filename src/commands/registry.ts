import type { ToolType } from '@/types/tools';
import type { IconName } from '@/components/shared/icons';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { isChanging, redo, undo } from '@/store/history';
import { toolManager } from '@/tools/tool-manager';
import * as edit from './edit';
import * as plan from './plan';
import * as file from './file';

export type CommandGroup = 'tools' | 'edit' | 'arrange' | 'plan' | 'view' | 'file';

export interface Command {
  id: string;
  /** Translation key. */
  label: string;
  group: CommandGroup;
  icon?: IconName;
  /** Keys as shown to the user; `Ctrl` reads as Cmd on a Mac. Extra ones are alternatives. */
  keys?: string[];
  /** Handled inside a tool, so the keys are listed but not bound here. */
  listed?: boolean;
  enabled?: () => boolean;
  /** For settings that switch on and off: whether it is on. */
  checked?: () => boolean;
  run: () => void;
}

const ui = () => useUIStore.getState();
const hasSelection = () => ui().selectedIds.length > 0;
const inPlan = () => ui().viewMode === 'plan';
const onUpperFloor = () => inPlan() && useProjectStore.getState().project.activeFloorIndex > 0;

/** Undo ends whatever is being drawn; a drag in progress is itself the thing to undo. */
function stepBack(): void {
  const dragging = isChanging();
  toolManager.cancel();
  if (!dragging) undo();
}

function stepForward(): void {
  toolManager.cancel();
  redo();
}

function toolCommand(tool: ToolType, ...keys: string[]): Command {
  return {
    id: `tool.${tool}`,
    label: `tool.${tool}`,
    group: 'tools',
    icon: tool,
    keys,
    run: () => {
      ui().setTool(tool);
      if (tool === 'stamp') ui().showPanel('library');
    },
  };
}

export const commands: Command[] = [
  toolCommand('select', 'V', '1'),
  toolCommand('wall', 'W', '2'),
  toolCommand('door', 'D', '3'),
  toolCommand('window', 'N', '4'),
  toolCommand('room', 'R', '5'),
  toolCommand('stair', 'H'),
  toolCommand('stamp', 'F', '8'),
  toolCommand('dimension', 'M', '6'),
  toolCommand('measure', 'K'),
  toolCommand('text', 'T', '7'),
  toolCommand('archline', 'L'),
  toolCommand('shape', 'O'),
  toolCommand('eraser', 'E', '9'),

  { id: 'edit.undo', label: 'ui.undo', group: 'edit', icon: 'undo', keys: ['Ctrl+Z'], enabled: () => isChanging() || useProjectStore.temporal.getState().pastStates.length > 0, run: stepBack },
  { id: 'edit.redo', label: 'ui.redo', group: 'edit', icon: 'redo', keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], enabled: () => useProjectStore.temporal.getState().futureStates.length > 0, run: stepForward },
  { id: 'edit.cut', label: 'command.cut', group: 'edit', icon: 'cut', keys: ['Ctrl+X'], enabled: hasSelection, run: edit.cutSelection },
  { id: 'edit.copy', label: 'command.copy', group: 'edit', icon: 'copy', keys: ['Ctrl+C'], enabled: hasSelection, run: edit.copySelection },
  { id: 'edit.paste', label: 'command.paste', group: 'edit', icon: 'paste', keys: ['Ctrl+V'], enabled: () => ui().clipboard !== null, run: () => edit.paste() },
  { id: 'edit.duplicate', label: 'command.duplicate', group: 'edit', icon: 'duplicate', keys: ['Ctrl+D'], enabled: hasSelection, run: edit.duplicateSelection },
  { id: 'edit.delete', label: 'command.delete', group: 'edit', icon: 'trash', keys: ['Delete', 'Backspace'], enabled: hasSelection, run: edit.deleteSelection },
  { id: 'edit.selectAll', label: 'command.selectAll', group: 'edit', icon: 'selectAll', keys: ['Ctrl+A'], run: edit.selectAll },
  { id: 'edit.selectSimilar', label: 'command.selectSimilar', group: 'edit', icon: 'selectAll', enabled: hasSelection, run: edit.selectSimilar },

  { id: 'arrange.rotate', label: 'command.rotate', group: 'arrange', icon: 'rotate', keys: ['R'], listed: true, enabled: edit.canTurn, run: () => edit.rotateSelection(90) },
  { id: 'arrange.rotateFine', label: 'command.rotateFine', group: 'arrange', icon: 'rotate', keys: ['Shift+R'], listed: true, enabled: edit.canTurn, run: () => edit.rotateSelection(15) },
  { id: 'arrange.mirrorX', label: 'command.mirrorX', group: 'arrange', icon: 'mirrorX', keys: ['Shift+H'], enabled: edit.canTurn, run: () => edit.mirrorSelection('x') },
  { id: 'arrange.mirrorY', label: 'command.mirrorY', group: 'arrange', icon: 'mirrorY', keys: ['Shift+V'], enabled: edit.canTurn, run: () => edit.mirrorSelection('y') },
  { id: 'arrange.alignLeft', label: 'command.alignLeft', group: 'arrange', icon: 'alignLeft', enabled: () => edit.canArrange(2), run: () => edit.alignSelection('left') },
  { id: 'arrange.alignCenter', label: 'command.alignCenter', group: 'arrange', icon: 'alignCenter', enabled: () => edit.canArrange(2), run: () => edit.alignSelection('center') },
  { id: 'arrange.alignRight', label: 'command.alignRight', group: 'arrange', icon: 'alignRight', enabled: () => edit.canArrange(2), run: () => edit.alignSelection('right') },
  { id: 'arrange.alignTop', label: 'command.alignTop', group: 'arrange', icon: 'alignTop', enabled: () => edit.canArrange(2), run: () => edit.alignSelection('top') },
  { id: 'arrange.alignMiddle', label: 'command.alignMiddle', group: 'arrange', icon: 'alignMiddle', enabled: () => edit.canArrange(2), run: () => edit.alignSelection('middle') },
  { id: 'arrange.alignBottom', label: 'command.alignBottom', group: 'arrange', icon: 'alignBottom', enabled: () => edit.canArrange(2), run: () => edit.alignSelection('bottom') },
  { id: 'arrange.distributeX', label: 'command.distributeX', group: 'arrange', icon: 'distributeX', enabled: () => edit.canArrange(3), run: () => edit.distributeSelection('x') },
  { id: 'arrange.distributeY', label: 'command.distributeY', group: 'arrange', icon: 'distributeY', enabled: () => edit.canArrange(3), run: () => edit.distributeSelection('y') },
  { id: 'arrange.front', label: 'command.bringToFront', group: 'arrange', icon: 'toFront', keys: [']'], enabled: hasSelection, run: () => edit.reorderSelection('front') },
  { id: 'arrange.back', label: 'command.sendToBack', group: 'arrange', icon: 'toBack', keys: ['['], enabled: hasSelection, run: () => edit.reorderSelection('back') },
  { id: 'arrange.lock', label: 'command.lock', group: 'arrange', icon: 'lock', keys: ['Ctrl+L'], enabled: hasSelection, run: edit.toggleLockSelection },
  { id: 'arrange.hide', label: 'command.hide', group: 'arrange', icon: 'eyeOff', keys: ['Ctrl+H'], enabled: hasSelection, run: edit.hideSelection },
  { id: 'arrange.showAll', label: 'command.showAll', group: 'arrange', icon: 'eye', keys: ['Ctrl+Shift+H'], run: edit.showAll },
  { id: 'arrange.unlockAll', label: 'command.unlockAll', group: 'arrange', icon: 'unlock', keys: ['Ctrl+Shift+L'], run: edit.unlockAll },

  { id: 'plan.rooms', label: 'command.detectRooms', group: 'plan', icon: 'room', enabled: inPlan, run: plan.detectAllRooms },
  { id: 'plan.dimensions', label: 'command.autoDimension', group: 'plan', icon: 'dimension', enabled: inPlan, run: plan.dimensionExterior },
  { id: 'plan.copyWallsBelow', label: 'command.copyWallsBelow', group: 'plan', icon: 'wall', enabled: onUpperFloor, run: plan.copyWallsBelow },
  { id: 'plan.addFloor', label: 'ui.addFloor', group: 'plan', icon: 'plus', run: () => {
    const store = useProjectStore.getState();
    store.addFloor();
    store.setActiveFloor(store.project.floors.length);
  } },

  { id: 'view.fit', label: 'ui.zoomToFit', group: 'view', icon: 'fit', keys: ['Shift+1'], enabled: inPlan, run: plan.zoomToFit },
  { id: 'view.actual', label: 'command.zoomActual', group: 'view', icon: 'search', keys: ['0'], enabled: inPlan, run: () => ui().zoomBy(1 / ui().zoom) },
  { id: 'view.fitSelection', label: 'command.zoomSelection', group: 'view', icon: 'zoomSelection', keys: ['Shift+2'], enabled: () => inPlan() && hasSelection(), run: plan.zoomToSelection },
  { id: 'view.zoomIn', label: 'command.zoomIn', group: 'view', icon: 'plus', keys: ['+'], enabled: inPlan, run: () => ui().zoomIn() },
  { id: 'view.zoomOut', label: 'command.zoomOut', group: 'view', icon: 'minus', keys: ['-'], enabled: inPlan, run: () => ui().zoomOut() },
  { id: 'view.grid', label: 'ui.grid', group: 'view', icon: 'grid', keys: ['G'], checked: () => ui().showGrid, run: () => ui().toggleGrid() },
  { id: 'view.snap', label: 'ui.snap', group: 'view', icon: 'snap', keys: ['S'], checked: () => ui().snapEnabled, run: () => ui().toggleSnap() },
  { id: 'view.ortho', label: 'ui.ortho', group: 'view', icon: 'ortho', keys: ['P'], checked: () => ui().orthoEnabled, run: () => ui().toggleOrtho() },
  { id: 'view.dimensions', label: 'ui.dimensions', group: 'view', icon: 'dimension', keys: ['C'], checked: () => ui().showDimensions, run: () => ui().toggleDimensions() },
  { id: 'view.rulers', label: 'ui.rulers', group: 'view', icon: 'ruler', checked: () => ui().showRulers, run: () => ui().toggleRulers() },
  { id: 'view.floorBelow', label: 'ui.floorBelow', group: 'view', icon: 'layers', keys: ['B'], enabled: onUpperFloor, checked: () => ui().showFloorBelow, run: () => ui().toggleFloorBelow() },
  { id: 'view.3d', label: 'command.toggle3d', group: 'view', icon: 'cube', keys: ['Shift+3'], run: () => ui().setViewMode(inPlan() ? 'isometric' : 'plan') },
  { id: 'view.shortcuts', label: 'ui.shortcuts', group: 'view', icon: 'keyboard', keys: ['?'], run: () => ui().setShortcutsOpen(true) },

  { id: 'file.new', label: 'ui.newProject', group: 'file', icon: 'file', run: () => { void file.newProject(); } },
  { id: 'file.open', label: 'ui.load', group: 'file', icon: 'folder', keys: ['Ctrl+O'], run: () => { void file.openProject(); } },
  { id: 'file.save', label: 'ui.save', group: 'file', icon: 'save', keys: ['Ctrl+S'], run: () => { void file.saveProject(); } },
  { id: 'file.saveAs', label: 'command.saveAs', group: 'file', icon: 'save', keys: ['Ctrl+Shift+S'], run: () => { void file.saveProject(true); } },
  { id: 'file.export', label: 'ui.export', group: 'file', icon: 'export', keys: ['Ctrl+E'], run: () => ui().setExportDialogOpen(true) },
  { id: 'file.clear', label: 'ui.clearCanvas', group: 'file', icon: 'trash', run: () => { void file.clearCanvas(); } },
];

const byId = new Map(commands.map((command) => [command.id, command]));

export function getCommand(id: string): Command {
  const command = byId.get(id);
  if (!command) throw new Error(`Unknown command: ${id}`);
  return command;
}

export function runCommand(id: string): boolean {
  const command = getCommand(id);
  if (command.enabled && !command.enabled()) return false;
  command.run();
  return true;
}

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** The key combination of an event in the same notation as `keys`. */
export function comboOf(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'code'> & Partial<Pick<KeyboardEvent, 'getModifierState'>>,
): string {
  // Many keyboards type [ and ] with AltGr, which Windows reports as Ctrl and Alt together.
  const altGr = event.getModifierState?.('AltGraph') ?? false;
  const digit = /^Digit(\d)$/.exec(event.code)?.[1];
  const isLetter = /^[a-z]$/i.test(event.key);
  // Shift only counts for letters and digits; for symbols it is part of typing them.
  const shift = event.shiftKey && (isLetter || digit !== undefined || event.key.length > 1) && event.key !== '?' && event.key !== '+';
  const key = shift && digit ? digit : isLetter ? event.key.toUpperCase() : event.key === '=' ? '+' : event.key;
  return [
    !altGr && (event.ctrlKey || event.metaKey) ? 'Ctrl' : '',
    !altGr && event.altKey ? 'Alt' : '',
    shift ? 'Shift' : '',
    key,
  ].filter(Boolean).join('+');
}

const bindings = new Map<string, Command>();
for (const command of commands) {
  if (command.listed) continue;
  for (const combo of command.keys ?? []) bindings.set(combo, command);
}

export function commandFor(combo: string): Command | undefined {
  return bindings.get(combo);
}

/** A key combination as printed on the user's keyboard. */
export function showKeys(combo: string): string {
  if (!isMac) return combo;
  return combo.replace('Ctrl', '⌘').replace('Shift', '⇧').replace('Alt', '⌥').replace(/\+(?=.)/g, '');
}

export function shortcutOf(id: string): string {
  const first = getCommand(id).keys?.[0];
  return first ? showKeys(first) : '';
}

import { useEffect } from 'react';
import { comboOf, commandFor, runCommand } from '@/commands/registry';
import { moveSelection } from '@/commands/edit';
import { isImperial } from '@/engine/snapping/grid';
import { beginChange, commitChange } from '@/store/history';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { toolManager } from '@/tools/tool-manager';

const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};
const PAN_STEP = 60;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));

/** Keyboard control for the whole app: the active tool first, then commands. */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    /** Holding an arrow key moves in many steps but undoes as one. */
    let nudging = false;
    const endNudge = () => {
      if (!nudging) return;
      nudging = false;
      commitChange();
    };

    function onArrow(event: KeyboardEvent): void {
      const direction = ARROWS[event.key];
      const ui = useUIStore.getState();
      if (!ui.selectedIds.length || ui.activeTool !== 'select') {
        const distance = event.shiftKey ? PAN_STEP / 3 : PAN_STEP;
        ui.panBy(-direction.x * distance, -direction.y * distance);
        return;
      }
      if (!nudging) {
        nudging = true;
        beginChange();
      }
      const imperial = isImperial(useProjectStore.getState().project.displayUnit);
      const step = imperial ? (event.shiftKey ? 0.25 : 1) * 0.0254 : event.shiftKey ? 0.01 : 0.05;
      moveSelection(direction.x * step, direction.y * step);
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.isComposing) return;
      const ui = useUIStore.getState();
      const combo = comboOf(event);
      const blocked = ui.exportDialogOpen || ui.supportDialogOpen || ui.suggestionDialogOpen || ui.confirmRequest !== null;
      if (!blocked && combo === 'Ctrl+K') {
        event.preventDefault();
        ui.setCommandPaletteOpen(!ui.commandPaletteOpen);
        return;
      }
      if (blocked || ui.commandPaletteOpen || ui.shortcutsOpen || ui.contextMenu) return;
      const typing = isTyping(event.target);
      // Saving and opening work from a text field too; everything else is left to the field.
      if (typing && !['Ctrl+S', 'Ctrl+Shift+S', 'Ctrl+O'].includes(combo)) return;

      const inPlan = ui.viewMode === 'plan';
      if (!typing && inPlan) {
        if (toolManager.onKeyDown(event)) {
          event.preventDefault();
          return;
        }
        if (ARROWS[event.key] && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          onArrow(event);
          return;
        }
        // Enter on a focused button presses that button.
        const onControl = event.target instanceof HTMLElement && event.target.closest('button, a, [role="menuitem"]') !== null;
        if (event.key === 'Enter' && !onControl && toolManager.finish()) {
          event.preventDefault();
          return;
        }
      }
      if (event.key === 'Escape') {
        endNudge();
        if (inPlan && toolManager.cancel()) return;
        if (ui.activeTool !== 'select') ui.setTool('select');
        else ui.clearSelection();
        return;
      }

      const command = commandFor(combo);
      if (!command) return;
      event.preventDefault();
      endNudge();
      if (event.repeat && !['edit.undo', 'edit.redo', 'view.zoomIn', 'view.zoomOut'].includes(command.id)) return;
      runCommand(command.id);
    }

    function onKeyUp(event: KeyboardEvent): void {
      if (ARROWS[event.key]) endNudge();
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', endNudge);
    window.addEventListener('mousedown', endNudge, true);
    return () => {
      endNudge();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', endNudge);
      window.removeEventListener('mousedown', endNudge, true);
    };
  }, []);
}

import { lazy, Suspense, useEffect } from 'react';
import { openFile } from '@/commands/file';
import { zoomToFit } from '@/commands/plan';
import SuggestionDialog from '@/components/dialogs/SuggestionDialog';
import SupportDialog from '@/components/dialogs/SupportDialog';
import { Tooltips } from '@/components/shared/Tooltips';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { restoreAutosave, startAutosave } from '@/store/autosave';
import { startStoreSync } from '@/store/sync';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';
import { BottomBar } from './BottomBar';
import { CanvasArea } from './CanvasArea';
import { LeftSidebar } from './LeftSidebar';
import { OptionsBar } from './OptionsBar';
import { CommandPalette, ConfirmDialog, ContextMenu, ShortcutsSheet, Toasts } from './Overlays';
import { RightSidebar } from './RightSidebar';
import { TopBar } from './TopBar';

const Plan3DViewer = lazy(() => import('@/components/viewer/Plan3DViewer'));
const ExportDialog = lazy(async () => ({ default: (await import('@/components/dialogs/ExportDialog')).ExportDialog }));

// Load the saved plan before the first paint, so an empty drawing never flashes.
restoreAutosave();

export function AppShell() {
  const exportDialogOpen = useUIStore((s) => s.exportDialogOpen);
  const supportDialogOpen = useUIStore((s) => s.supportDialogOpen);
  const suggestionDialogOpen = useUIStore((s) => s.suggestionDialogOpen);
  const commandPaletteOpen = useUIStore((s) => s.commandPaletteOpen);
  const shortcutsOpen = useUIStore((s) => s.shortcutsOpen);
  const language = useUIStore((s) => s.language);
  const modelView = useUIStore((s) => s.viewMode === 'isometric');
  const t = useTranslation();

  useKeyboardShortcuts();
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  useEffect(() => {
    const stopSync = startStoreSync();
    const stopAutosave = startAutosave();
    zoomToFit();
    return () => {
      stopSync();
      stopAutosave();
    };
  }, []);

  useEffect(() => {
    const phone = window.matchMedia('(max-width: 767px)');
    const apply = () => {
      useUIStore.getState().setIsMobile(phone.matches);
      // On a phone the panels would cover the plan.
      if (phone.matches) useUIStore.setState({ rightSidebarOpen: false, leftSidebarOpen: false });
    };
    apply();
    phone.addEventListener('change', apply);
    return () => phone.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const onDragOver = (event: DragEvent) => { if (hasFiles(event)) event.preventDefault(); };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      const file = event.dataTransfer!.files[0];
      if (file) void openFile(file);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <div className="ep-app">
      <TopBar />
      {!modelView && <OptionsBar />}
      <main className="ep-workspace">
        {!modelView && <LeftSidebar />}
        <div className="ep-stage">
          {modelView ? (
            <Suspense fallback={<div className="ep-three-view items-center justify-center text-sm" role="status">{t('viewer.loading')}</div>}>
              <Plan3DViewer />
            </Suspense>
          ) : <CanvasArea />}
          <Toasts />
        </div>
        <RightSidebar />
      </main>
      <BottomBar />
      <ContextMenu />
      <Tooltips />
      {commandPaletteOpen && <CommandPalette />}
      {shortcutsOpen && <ShortcutsSheet />}
      {exportDialogOpen && <Suspense fallback={null}><ExportDialog /></Suspense>}
      {supportDialogOpen && <SupportDialog />}
      {suggestionDialogOpen && <SuggestionDialog />}
      <ConfirmDialog />
    </div>
  );
}

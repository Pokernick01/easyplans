import { lazy, Suspense, useEffect } from 'react';
import { TopBar } from './TopBar.tsx';
import { LeftSidebar } from './LeftSidebar.tsx';
import { CanvasArea } from './CanvasArea.tsx';
import { RightSidebar } from './RightSidebar.tsx';
import { BottomBar } from './BottomBar.tsx';
import SupportDialog from '@/components/dialogs/SupportDialog.tsx';
import SuggestionDialog from '@/components/dialogs/SuggestionDialog.tsx';
import { useUIStore } from '@/store/ui-store.ts';
import { useProjectStore } from '@/store/project-store.ts';

import { useTranslation } from '@/utils/i18n';

const Plan3DViewer = lazy(() => import('@/components/viewer/Plan3DViewer'));
const ExportDialog = lazy(async () => ({ default: (await import('@/components/dialogs/ExportDialog')).ExportDialog }));

export function AppShell() {
  const exportDialogOpen = useUIStore((s) => s.exportDialogOpen);
  const supportDialogOpen = useUIStore((s) => s.supportDialogOpen);
  const suggestionDialogOpen = useUIStore((s) => s.suggestionDialogOpen);
  const t = useTranslation();
  const language = useUIStore((s) => s.language);
  const modelView = useUIStore((s) => s.viewMode === 'isometric');
  const setIsMobile = useUIStore((s) => s.setIsMobile);

  useEffect(() => { document.documentElement.lang = language; }, [language]);

  // Auto-load saved project from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('easyplans-project');
      if (saved) {
        const data = JSON.parse(saved);
        useProjectStore.getState().loadProject(data);
      }
    } catch (e) {
      console.warn('Failed to load saved project from localStorage:', e);
    }
  }, []);

  // Auto-save project to localStorage with 2s debounce
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const unsubscribe = useProjectStore.subscribe(() => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        try {
          const json = useProjectStore.getState().getProjectJSON();
          localStorage.setItem('easyplans-project', json);
        } catch (e) {
          console.warn('Failed to auto-save project to localStorage:', e);
        }
      }, 2000);
    });

    return () => {
      unsubscribe();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  // Listen for viewport size changes
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const applyLayoutForViewport = (mobile: boolean) => {
      setIsMobile(mobile);
      if (!mobile) return;
      // Ensure canvas is visible on first mobile load.
      useUIStore.setState({
        rightSidebarOpen: false,
        leftSidebarOpen: false,
      });
    };

    applyLayoutForViewport(mq.matches);
    const handler = (e: MediaQueryListEvent) => applyLayoutForViewport(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [setIsMobile]);

  return (
    <div className="w-full h-full flex flex-col" style={{ background: '#f4f1ec' }}>
      <TopBar />
      <div className="flex flex-1 overflow-hidden relative" style={{ minWidth: 0 }}>
        {!modelView && <LeftSidebar />}
        {modelView ? (
          <Suspense fallback={<div className="ep-three-view items-center justify-center text-sm" role="status">{t('viewer.loading')}</div>}>
            <Plan3DViewer />
          </Suspense>
        ) : <CanvasArea />}
        <RightSidebar />
      </div>
      <BottomBar />
      {exportDialogOpen && <Suspense fallback={null}><ExportDialog /></Suspense>}
      {supportDialogOpen && <SupportDialog />}
      {suggestionDialogOpen && <SuggestionDialog />}
    </div>
  );
}

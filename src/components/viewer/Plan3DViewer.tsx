import { useEffect, useRef, useState } from 'react';
import { CanvasArea } from '@/components/layout/CanvasArea';
import { buildPlanModelFromState } from '@/engine/geometry/plan-model';
import { getStampById } from '@/library';
import { setViewerCapture } from '@/renderer/viewer-capture';
import { placeFurnitureStamp, snapStampPosition } from '@/tools/stamp-tool';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';
import { createPlanViewport } from '@/renderer/webgl/plan-viewport';
import type { CameraView } from '@/renderer/webgl/plan-viewport';

const frontAngles = { north: 0, east: 90, south: 180, west: 270 };

export default function Plan3DViewer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<ReturnType<typeof createPlanViewport> | null>(null);
  const [failed, setFailed] = useState(false);
  const [cutaway, setCutaway] = useState(false);
  const activeTool = useUIStore((s) => s.activeTool);
  const activeStampId = useUIStore((s) => s.activeStampId);
  const language = useUIStore((s) => s.language);
  const panelOpen = useUIStore((s) => s.rightSidebarOpen);
  const panel = useUIStore((s) => s.rightSidebarTab);
  const floor = useProjectStore((s) => s.project.floors[s.project.activeFloorIndex]);
  const t = useTranslation();
  const stamp = activeTool === 'stamp' && activeStampId ? getStampById(activeStampId) : undefined;
  const empty = !Object.values(floor?.elements ?? {}).some((element) =>
    element.visible && ['wall', 'room', 'stair', 'furniture'].includes(element.type));
  const stampName = stamp ? (language === 'es' ? stamp.nameEs : stamp.name) : '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || failed) return;

    let mounted = true;
    const onFailure = () => queueMicrotask(() => {
      if (mounted) setFailed(true);
    });
    let viewport: ReturnType<typeof createPlanViewport> | null = null;
    const selectItem = (id: string) => {
      const ui = useUIStore.getState();
      ui.setTool('select');
      ui.select([id]);
      ui.setRightSidebarTab('properties');
      if (!ui.rightSidebarOpen) ui.toggleRightSidebar();
    };

    try {
      viewport = createPlanViewport(canvas, (id, point) => {
        if (useUIStore.getState().exportDialogOpen) return;
        const ui = useUIStore.getState();
        if (ui.activeTool === 'stamp' && ui.activeStampId) {
          if (point) {
            const placed = placeFurnitureStamp(snapStampPosition(point), ui.activeStampId, 0);
            selectItem(placed);
          }
        } else if (id) {
          selectItem(id);
        } else {
          ui.clearSelection();
        }
      }, onFailure);
      viewportRef.current = viewport;
      const controller = viewport;
      const initial = useProjectStore.getState();
      const updatePlan = (state: typeof initial) => {
        if (!state.project.floors[state.project.activeFloorIndex]) return;
        controller.setFrontAngle(frontAngles[state.project.frontDirection ?? 'north'] + (state.project.northAngle ?? 0));
        controller.updatePlan(buildPlanModelFromState(state));
      };
      updatePlan(initial);
      controller.select(useUIStore.getState().selectedIds[0] ?? null);
      const unsubscribeProject = useProjectStore.subscribe((state, previous) => {
        const current = state.project;
        const old = previous.project;
        controller.setFrontAngle(frontAngles[current.frontDirection ?? 'north'] + (current.northAngle ?? 0));
        if (current.id === old.id &&
            current.floors[current.activeFloorIndex] === old.floors[old.activeFloorIndex]) return;
        try {
          updatePlan(state);
        } catch (error) {
          console.error('Failed to update the 3D model:', error);
          onFailure();
        }
      });
      const unsubscribeUI = useUIStore.subscribe((state, previous) => {
        if (state.selectedIds !== previous.selectedIds) controller.select(state.selectedIds[0] ?? null);
      });
      const unregisterCapture = setViewerCapture(controller.snapshot);
      return () => {
        mounted = false;
        unregisterCapture();
        unsubscribeProject();
        unsubscribeUI();
        controller.dispose();
        viewportRef.current = null;
      };
    } catch (error) {
      viewport?.dispose();
      viewportRef.current = null;
      console.info('Using the drawing-based 3D preview:', error);
      onFailure();
      return () => { mounted = false; };
    }
  }, [failed]);

  function cameraView(view: CameraView) {
    viewportRef.current?.fit(view);
  }

  function showPanel(tab: 'library' | 'properties') {
    const ui = useUIStore.getState();
    if (ui.rightSidebarOpen && ui.rightSidebarTab === tab) {
      ui.toggleRightSidebar();
      return;
    }
    ui.setRightSidebarTab(tab);
    if (!ui.rightSidebarOpen) ui.toggleRightSidebar();
  }

  if (failed) {
    return (
      <div className="ep-three-view">
        <CanvasArea />
        <div className="ep-three-fallback" role="status">{t('viewer.fallback')}</div>
      </div>
    );
  }

  return (
    <section className="ep-three-view" aria-label={t('view.isometric')}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className={stamp ? 'ep-three-canvas is-placing' : 'ep-three-canvas'}
        aria-label={t('viewer.canvas')}
        onKeyDown={(event) => {
          const viewer = viewportRef.current;
          if (!viewer || event.ctrlKey || event.metaKey || event.altKey) return;
          switch (event.key) {
            case 'ArrowLeft': viewer.orbit(-0.16, 0); break;
            case 'ArrowRight': viewer.orbit(0.16, 0); break;
            case 'ArrowUp': viewer.orbit(0, -0.12); break;
            case 'ArrowDown': viewer.orbit(0, 0.12); break;
            case '+':
            case '=': viewer.zoom(1.2); break;
            case '-': viewer.zoom(1 / 1.2); break;
            case 'Home': viewer.fit('orbit'); break;
            case 'Escape': useUIStore.getState().setTool('select'); break;
            default: return;
          }
          event.preventDefault();
        }}
      />
      <div className="ep-three-heading">
        <strong>{floor?.name || t('view.isometric')}</strong>
        {!empty && <span>{t('viewer.dragHint')}</span>}
      </div>
      <div className="ep-three-tools" role="group" aria-label={t('viewer.camera')}>
        <button type="button" onClick={() => cameraView('orbit')} title={t('viewer.reset')}>{t('viewer.reset')}</button>
        <button type="button" onClick={() => cameraView('top')}>{t('viewer.top')}</button>
        <button type="button" onClick={() => cameraView('front')}>{t('viewer.front')}</button>
        <button type="button" aria-pressed={cutaway} onClick={() => {
          viewportRef.current?.cut(!cutaway);
          setCutaway(!cutaway);
        }}>{t('viewer.cutaway')}</button>
      </div>
      {empty && !stamp && (
        <div className="ep-three-empty">
          <h2>{t('viewer.empty')}</h2>
          <button type="button" className="ep-btn-secondary" onClick={() => useUIStore.getState().setViewMode('plan')}>
            {t('viewer.backToPlan')}
          </button>
        </div>
      )}
      {stamp && (
        <div className="ep-three-placement" role="status">
          <span>{stampName} · {t('viewer.place')}</span>
          <button type="button" onClick={() => useUIStore.getState().setTool('select')}>{t('dialog.cancel')}</button>
        </div>
      )}
      <div className="ep-three-bottom">
        <div role="group" aria-label={t('viewer.panels')}>
          <button id="viewer-library-button" type="button" aria-expanded={panelOpen && panel === 'library'}
            onClick={() => showPanel('library')}>{t('viewer.library')}</button>
          <button id="viewer-properties-button" type="button" aria-expanded={panelOpen && panel === 'properties'}
            onClick={() => showPanel('properties')}>{t('tab.properties')}</button>
        </div>
        <div role="group" aria-label={t('viewer.zoom')}>
          <button type="button" aria-label={t('viewer.zoomOut')} onClick={() => viewportRef.current?.zoom(1 / 1.2)}>−</button>
          <button type="button" aria-label={t('viewer.zoomIn')} onClick={() => viewportRef.current?.zoom(1.2)}>+</button>
        </div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { CanvasArea } from '@/components/layout/CanvasArea';
import { buildPlanModelFromState } from '@/engine/geometry/plan-model';
import { getStampById } from '@/library';
import { setViewerCapture } from '@/renderer/viewer-capture';
import { placeFurnitureStamp, snapStampPosition } from '@/tools/stamp-tool';
import { redo, undo } from '@/store/history';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';
import { createPlanViewport } from '@/renderer/webgl/plan-viewport';
import type { CameraView, WalkPrompt } from '@/renderer/webgl/plan-viewport';
import type { FurnitureEditMode } from '@/renderer/webgl/furniture-controls';
import type { WalkDirection } from '@/renderer/webgl/walk-camera';
import { Icon } from '@/components/shared/icons';
import { WalkPad } from './WalkPad';

const movementKeys: Record<string, WalkDirection> = {
  w: 'forward', arrowup: 'forward', a: 'left', arrowleft: 'left',
  s: 'back', arrowdown: 'back', d: 'right', arrowright: 'right',
};
const nudges: Record<string, { x: number; y: number }> = {
  arrowup: { x: 0, y: -0.1 }, arrowdown: { x: 0, y: 0.1 },
  arrowleft: { x: -0.1, y: 0 }, arrowright: { x: 0.1, y: 0 },
};
const stationary = { x: 0, y: 0 };
const frontAngles = { north: 0, east: 90, south: 180, west: 270 };

export default function Plan3DViewer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<ReturnType<typeof createPlanViewport> | null>(null);
  const [failed, setFailed] = useState(false);
  const [cutaway, setCutaway] = useState(false);
  const [walking, setWalking] = useState(false);
  const [walkPrompt, setWalkPrompt] = useState<WalkPrompt | null>(null);
  const [walkError, setWalkError] = useState(false);
  const [editMode, setEditMode] = useState<FurnitureEditMode | null>(null);
  const walkToggleRef = useRef<HTMLButtonElement>(null);
  const previousPanelOpen = useRef(false);
  const selectedId = useUIStore((s) => s.selectedIds[0]);
  const activeTool = useUIStore((s) => s.activeTool);
  const activeStampId = useUIStore((s) => s.activeStampId);
  const language = useUIStore((s) => s.language);
  const panelOpen = useUIStore((s) => s.rightSidebarOpen);
  const panel = useUIStore((s) => s.rightSidebarTab);
  const floor = useProjectStore((s) => s.project.floors[s.project.activeFloorIndex]);
  const hasAdjacentStairs = useProjectStore(({ project }) => {
    const index = project.activeFloorIndex;
    return [index - 1, index + 1].some((i) => Object.values(project.floors[i]?.elements ?? {}).some((element) =>
      element.type === 'stair' && element.visible && element.width > 0.05 && element.length > 0.05 &&
      (i < index ? element.direction !== 'down' : element.direction === 'down')));
  });
  const t = useTranslation();
  const selected = selectedId ? floor?.elements[selectedId] : undefined;
  const furniture = selected?.type === 'furniture' && !selected.locked && selected.visible ? selected : null;
  const furnitureId = furniture?.id;
  const furnitureStamp = furniture ? getStampById(furniture.stampId) : undefined;
  const furnitureName = furnitureStamp ? (language === 'es' ? furnitureStamp.nameEs : furnitureStamp.name) : t('prop.furniture');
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
      const project = useProjectStore.getState().project;
      const item = project.floors[project.activeFloorIndex]?.elements[id];
      ui.setTool('select');
      ui.select([id]);
      ui.setRightSidebarTab('properties');
      if (!ui.rightSidebarOpen && (!ui.isMobile || item?.type !== 'furniture')) ui.toggleRightSidebar();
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
      }, onFailure, (id, transform) => {
        const state = useProjectStore.getState();
        const floorIndex = state.project.activeFloorIndex;
        const item = state.project.floors[floorIndex]?.elements[id];
        if (item?.type !== 'furniture' || item.locked || !item.visible) return;
        state.updateElement(floorIndex, id, transform);
      }, setWalkPrompt, (index) => {
        useUIStore.getState().clearSelection();
        useProjectStore.getState().setActiveFloor(index);
      });
      viewportRef.current = viewport;
      const controller = viewport;
      const initial = useProjectStore.getState();
      const updatePlan = (state: typeof initial) => {
        const { project } = state;
        const index = project.activeFloorIndex;
        if (!project.floors[index]) return;
        const adjacent = [index - 1, index + 1].filter((i) => project.floors[i]).map((i) =>
          buildPlanModelFromState({ ...state, project: { ...project, activeFloorIndex: i } }));
        controller.setFrontAngle(frontAngles[project.frontDirection ?? 'north'] + (project.northAngle ?? 0));
        controller.updatePlan(buildPlanModelFromState(state), adjacent);
      };
      updatePlan(initial);
      controller.select(useUIStore.getState().selectedIds[0] ?? null);
      controller.setFurnitureSnap(useUIStore.getState().snapEnabled);
      const unsubscribeProject = useProjectStore.subscribe((state, previous) => {
        const current = state.project;
        const old = previous.project;
        controller.setFrontAngle(frontAngles[current.frontDirection ?? 'north'] + (current.northAngle ?? 0));
        const index = current.activeFloorIndex;
        if (current.id === old.id && index === old.activeFloorIndex &&
            [index - 1, index, index + 1].every((i) => current.floors[i] === old.floors[i])) return;
        try {
          updatePlan(state);
        } catch (error) {
          console.error('Failed to update the 3D model:', error);
          onFailure();
        }
      });
      const unsubscribeUI = useUIStore.subscribe((state, previous) => {
        if (state.selectedIds !== previous.selectedIds) controller.select(state.selectedIds[0] ?? null);
        if (state.snapEnabled !== previous.snapEnabled) controller.setFurnitureSnap(state.snapEnabled);
        if (state.exportDialogOpen && !previous.exportDialogOpen) {
          controller.stopWalking();
          controller.cancelFurniture();
        }
      });
      const unregisterCapture = setViewerCapture(controller.snapshot);
      return () => {
        mounted = false;
        unregisterCapture();
        unsubscribeProject();
        unsubscribeUI();
        controller.dispose();
        viewportRef.current = null;
        const ui = useUIStore.getState();
        if (previousPanelOpen.current && !ui.rightSidebarOpen) ui.toggleRightSidebar();
        previousPanelOpen.current = false;
      };
    } catch (error) {
      viewport?.dispose();
      viewportRef.current = null;
      console.info('Using the drawing-based 3D preview:', error);
      onFailure();
      return () => { mounted = false; };
    }
  }, [failed]);

  useEffect(() => {
    viewportRef.current?.setFurnitureMode(furnitureId && !walking ? editMode : null);
  }, [furnitureId, editMode, walking, failed]);

  function beginWalk() {
    setWalkError(false);
    const ui = useUIStore.getState();
    if (!viewportRef.current?.enterWalk()) {
      setWalkError(true);
      return;
    }
    previousPanelOpen.current = ui.rightSidebarOpen;
    if (ui.rightSidebarOpen) ui.toggleRightSidebar();
    setEditMode(null);
    setWalking(true);
    canvasRef.current?.focus({ preventScroll: true });
  }

  function endWalk() {
    viewportRef.current?.exitWalk();
    setWalking(false);
    setWalkPrompt(null);
    const ui = useUIStore.getState();
    if (previousPanelOpen.current && !ui.rightSidebarOpen) ui.toggleRightSidebar();
    previousPanelOpen.current = false;
    requestAnimationFrame(() => walkToggleRef.current?.focus({ preventScroll: true }));
  }

  function toggleFurnitureMode(mode: FurnitureEditMode) {
    setEditMode(editMode === mode ? null : mode);
    const ui = useUIStore.getState();
    if (ui.isMobile && ui.rightSidebarOpen) ui.toggleRightSidebar();
    canvasRef.current?.focus({ preventScroll: true });
  }

  function handleCanvasKeys(event: KeyboardEvent<HTMLCanvasElement>) {
    const viewer = viewportRef.current;
    if (!viewer || event.ctrlKey || event.metaKey || event.altKey || useUIStore.getState().exportDialogOpen) return;
    const key = event.key.toLowerCase();
    if (walking) {
      if (key === 'escape') endWalk();
      else if (key === 'home') viewer.resetWalk();
      else if (key === 'f') { if (!event.repeat) viewer.interact(); }
      else if (key === 'q' || key === 'e') viewer.lookWalk(key === 'q' ? -38 : 38, 0);
      else if (key === 'pageup' || key === 'pagedown') viewer.lookWalk(0, key === 'pageup' ? -32 : 32);
      else if (movementKeys[key]) viewer.walkInput('key:' + key, movementKeys[key]);
      else return;
    } else if (key === 'escape' && furniture && editMode) {
      viewer.cancelFurniture();
      setEditMode(null);
    } else if (furniture && editMode === 'move' && nudges[key]) {
      viewer.nudgeFurniture(nudges[key], 0);
    } else if (furniture && editMode === 'rotate' && (key === 'arrowleft' || key === 'arrowright')) {
      viewer.nudgeFurniture(stationary, key === 'arrowleft' ? -15 : 15);
    } else {
      switch (key) {
        case 'arrowleft': viewer.orbit(-0.16, 0); break;
        case 'arrowright': viewer.orbit(0.16, 0); break;
        case 'arrowup': viewer.orbit(0, -0.12); break;
        case 'arrowdown': viewer.orbit(0, 0.12); break;
        case '+':
        case '=': viewer.zoom(1.2); break;
        case '-': viewer.zoom(1 / 1.2); break;
        case 'home': viewer.fit('orbit'); break;
        default: return;
      }
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function handleStageKeys(event: KeyboardEvent<HTMLElement>) {
    if (walking && event.key === 'Escape' && !useUIStore.getState().exportDialogOpen) {
      event.preventDefault();
      event.stopPropagation();
      endWalk();
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey || useUIStore.getState().exportDialogOpen) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    event.stopPropagation();
    if (viewportRef.current?.cancelFurniture()) return;
    if (key === 'y' || event.shiftKey) redo();
    else undo();
  }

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
    <section className="ep-three-view" aria-label={t('view.isometric')} onKeyDown={handleStageKeys}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className={'ep-three-canvas' + (walking ? ' is-walking' : stamp ? ' is-placing' : '')}
        aria-label={t(walking ? 'walk.canvas' : 'viewer.canvas')}
        onKeyDown={handleCanvasKeys}
        onKeyUp={(event) => {
          if (walking) viewportRef.current?.walkInput('key:' + event.key.toLowerCase(), null);
        }}
        onBlur={() => { if (walking) viewportRef.current?.stopWalking(); }}
      />
      <div className={'ep-three-heading' + (walking ? ' is-walking' : '')}>
        <strong>{floor?.name || t('view.isometric')}</strong>
        {!empty && !walking && !(furniture && editMode) && <span>{t('viewer.dragHint')}</span>}
      </div>
      <div className="ep-three-tools" role="group" aria-label={t('viewer.camera')}>
        {walking ? (
          <>
            <button type="button" onClick={() => { viewportRef.current?.resetWalk(); canvasRef.current?.focus(); }}>{t('walk.restart')}</button>
            <button type="button" className="ep-walk-toggle" onClick={endWalk}><Icon name="close" size={14} />{t('walk.exit')}</button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => cameraView('orbit')}>{t('viewer.reset')}</button>
            <button type="button" onClick={() => cameraView('top')}>{t('viewer.top')}</button>
            <button type="button" onClick={() => cameraView('front')}>{t('viewer.front')}</button>
            <button type="button" aria-pressed={cutaway} onClick={() => {
              viewportRef.current?.cut(!cutaway);
              setCutaway(!cutaway);
            }}>{t('viewer.cutaway')}</button>
            <span className="ep-three-tools-divider" aria-hidden="true" />
            <button ref={walkToggleRef} type="button" className="ep-walk-toggle" disabled={empty && !hasAdjacentStairs} onClick={beginWalk}><Icon name="walk" size={14} />{t('walk.enter')}</button>
          </>
        )}
      </div>
      {walkError && !walking && <p className="ep-walk-error" role="alert">{t('walk.noStart')}</p>}
      {walking && (
        <div className="ep-walk-hud">
          <WalkPad
            step={(direction) => viewportRef.current?.stepWalk(direction)}
            input={(id, direction) => viewportRef.current?.walkInput(id, direction)}
          />
          <div className="ep-walk-context">
            {walkPrompt && (walkPrompt.kind === 'open' || walkPrompt.kind === 'close' ||
              walkPrompt.kind === 'ascend' || walkPrompt.kind === 'descend') ? (
                <button type="button" className="ep-walk-interact" aria-keyshortcuts="F" onClick={() => {
                  canvasRef.current?.focus({ preventScroll: true });
                  viewportRef.current?.interact();
                }}>
                  <span>{t('walk.' + walkPrompt.kind)}{'floor' in walkPrompt && <small>{walkPrompt.floor}</small>}</span>
                  <kbd className="ep-walk-desktop" aria-hidden="true">F</kbd>
                </button>
              ) : walkPrompt ? (
                <p className="ep-walk-hint" role="status">
                  {t('walk.' + walkPrompt.kind)}{'floor' in walkPrompt && <strong> {walkPrompt.floor}</strong>}
                </p>
              ) : (
                <p className="ep-walk-hint">
                  <span className="ep-walk-desktop">{t('walk.desktopHint')}</span>
                  <span className="ep-walk-touch">{t('walk.touchHint')}</span>
                </p>
              )}
          </div>
        </div>
      )}
      {!walking && furniture && !stamp && (
        <div className="ep-furniture-tools" role="group" aria-label={t('furniture.transform')}>
          <div className="ep-furniture-summary">
            <strong>{furnitureName}</strong>
            {editMode && <span>{t(editMode === 'move' ? 'furniture.moveHint' : 'furniture.rotateHint')}</span>}
          </div>
          <div className="ep-furniture-actions">
            <button type="button" aria-pressed={editMode === 'move'} onClick={() => toggleFurnitureMode('move')}>{t('furniture.move')}</button>
            <button type="button" aria-pressed={editMode === 'rotate'} onClick={() => toggleFurnitureMode('rotate')}>{t('furniture.rotate')}</button>
            {editMode === 'rotate' && (
              <>
                <button type="button" aria-label={t('furniture.rotateLeft')} onClick={() => viewportRef.current?.nudgeFurniture(stationary, -15)}>−15°</button>
                <button type="button" aria-label={t('furniture.rotateRight')} onClick={() => viewportRef.current?.nudgeFurniture(stationary, 15)}>+15°</button>
              </>
            )}
          </div>
        </div>
      )}
      {!walking && empty && !stamp && (
        <div className="ep-three-empty">
          <h2>{t('viewer.empty')}</h2>
          <button type="button" className="ep-btn-secondary" onClick={() => useUIStore.getState().setViewMode('plan')}>
            {t('viewer.backToPlan')}
          </button>
        </div>
      )}
      {!walking && stamp && (
        <div className="ep-three-placement" role="status">
          <span>{stampName} · {t('viewer.place')}</span>
          <button type="button" onClick={() => useUIStore.getState().setTool('select')}>{t('dialog.cancel')}</button>
        </div>
      )}
      {!walking && <div className="ep-three-bottom">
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
      </div>}
    </section>
  );
}

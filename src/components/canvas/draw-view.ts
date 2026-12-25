import type { Camera } from '@/renderer/camera';
import type { CanvasManager } from '@/renderer/canvas-manager';
import { getBounds } from '@/engine/geometry/element-geometry';
import { gridSteps } from '@/engine/snapping/grid';
import { drawPlanOrientationOverlay } from '@/renderer/view-renderers/orientation-overlay';
import { renderFloorBelow, renderPlanScene, toRenderData } from '@/renderer/view-renderers/plan-renderer';
import { floorBelow } from '@/store/floor-below';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { toolManager } from '@/tools/tool-manager';
import { drawBasic3D } from './basic-3d';
import { drawGrid, drawPaper, drawRulers, RULER_SIZE } from './grid-and-rulers';
import { drawHover, drawPreview, drawReadout, drawSelection, drawSnap } from './overlay';

/** Paint one frame of the drawing area. */
export function drawView(manager: CanvasManager, camera: Camera, pointerInside: boolean): void {
  const ctx = manager.getContext();
  const size = { width: manager.getWidth(), height: manager.getHeight() };
  const ui = useUIStore.getState();
  const { project } = useProjectStore.getState();
  camera.update(ui.zoom, ui.panOffset.x, ui.panOffset.y, size.width, size.height, manager.getDPR());
  camera.resetTransform(ctx);
  drawPaper(ctx, size.width, size.height);

  if (ui.viewMode === 'isometric') {
    drawBasic3D(ctx, camera, size.width, size.height);
    return;
  }
  const elements = project.floors[project.activeFloorIndex]?.elements;
  if (!elements) return;

  const unit = project.displayUnit;
  const steps = gridSteps(camera.getPixelsPerMeter(), unit, ui.gridSize);
  if (ui.showGrid) drawGrid(ctx, camera, steps, size.width, size.height);

  // The text being typed is shown by the editor on top of the canvas.
  const data = toRenderData(Object.values(elements));
  if (ui.editingId) {
    data.texts = data.texts.filter((label) => label.id !== ui.editingId);
    data.rooms = data.rooms.map((room) => (room.id === ui.editingId ? { ...room, label: '' } : room));
  }
  camera.applyTransform(ctx);
  const below = ui.showFloorBelow ? floorBelow() : null;
  if (below) renderFloorBelow(ctx, toRenderData(Object.values(below)), camera.getPixelsPerMeter());
  renderPlanScene(ctx, data, { displayUnit: unit, pixelsPerMeter: camera.getPixelsPerMeter(), showDimensions: ui.showDimensions, thinDimensions: true });
  camera.resetTransform(ctx);

  const selection = ui.selectedIds.flatMap((id) => elements[id] ?? []);
  const hovered = ui.hoveredId && !ui.selectedIds.includes(ui.hoveredId) ? elements[ui.hoveredId] : undefined;
  if (hovered) drawHover(ctx, camera, hovered, elements);
  drawSelection(ctx, camera, selection, elements, ui.activeTool === 'select' && !ui.editingId);

  const preview = toolManager.getPreview();
  if (preview) drawPreview(ctx, camera, preview, elements, unit);
  const snap = toolManager.getSnap();
  if (snap) drawSnap(ctx, camera, snap);

  drawPlanOrientationOverlay(ctx, size.width, project.frontDirection ?? 'north', project.northAngle ?? 0, ui.showRulers ? RULER_SIZE : 0);
  if (ui.showRulers) {
    drawRulers(ctx, camera, steps, unit, size, pointerInside ? ui.cursorWorldPos : null, getBounds(selection, elements));
  }
  const readout = toolManager.getReadout();
  if (readout) drawReadout(ctx, camera, readout, size);
}

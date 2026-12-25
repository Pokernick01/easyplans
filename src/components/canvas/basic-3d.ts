import { Camera } from '@/renderer/camera';
import type { FurnitureItem } from '@/types/elements';
import { buildPlanModelFromState } from '@/engine/geometry/plan-model';
import { buildDerivedSceneGeometry } from '@/engine/geometry/geometry-engine';
import { renderDerivedScene } from '@/renderer/view-renderers/scene-renderer';
import { LABEL_FONT } from '@/renderer/view-renderers/plan-renderer';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { t } from '@/utils/i18n';

/** Canvas 2D stand-in for the 3D view, used where WebGL is not available. */
export function drawBasic3D(ctx: CanvasRenderingContext2D, camera: Camera, width: number, height: number): void {
  const state = useProjectStore.getState();
  const { project } = state;
  const { isoRotation, isoElevation } = useUIStore.getState();
  camera.resetTransform(ctx);
  try {
    const scene = buildDerivedSceneGeometry(buildPlanModelFromState(state), {
      mode: 'isometric',
      facadeDirection: 'south',
      sectionDirection: 'south',
      sectionOffset: 0,
      isoRotation,
      isoElevation,
    });
    if (scene.kind !== 'isometric') return;
    const furniture = Object.values(project.floors[project.activeFloorIndex].elements)
      .filter((el): el is FurnitureItem => el.type === 'furniture');
    renderDerivedScene(
      ctx, width, height, scene, camera.getPixelsPerMeter(), furniture, project.frontDirection ?? 'north', project.northAngle ?? 0,
    );
  } catch (error) {
    console.error('Basic 3D preview failed:', error);
    camera.resetTransform(ctx);
    ctx.fillStyle = '#6b6560';
    ctx.font = `14px ${LABEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(t('viewer.basicError'), width / 2, height / 2);
  }
}

/** The basic 3D view as a picture, for export. */
export function basic3DPicture(): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const camera = new Camera();
  camera.update(useUIStore.getState().zoom, 0, 0, canvas.width / 2, canvas.height / 2, 2);
  drawBasic3D(ctx, camera, canvas.width / 2, canvas.height / 2);
  return canvas;
}

export const VIEW_PRESETS = [
  { label: 'viewer.iso', rotation: 45, elevation: 30 },
  { label: 'viewer.top', rotation: 0, elevation: 85 },
  { label: 'viewer.front', rotation: 0, elevation: 5 },
  { label: 'viewer.side', rotation: 90, elevation: 5 },
] as const;

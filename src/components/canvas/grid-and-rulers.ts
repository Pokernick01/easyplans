import type { Camera } from '@/renderer/camera';
import type { GridSteps } from '@/engine/snapping/grid';
import { LABEL_FONT } from '@/renderer/view-renderers/plan-renderer';
import { isImperial } from '@/engine/snapping/grid';
import { metersToUnit } from '@/utils/units';
import type { DisplayUnit } from '@/utils/units';
import type { Point, Rect } from '@/types/geometry';

export const RULER_SIZE = 22;

const PAPER = '#faf8f4';
const RULER_PAPER = '#f1ede6';
const RULER_LINE = '#cfc8bd';
const RULER_TEXT = '#6b6560';
const ACCENT = '#2d6a4f';

/** Position hairlines on whole device pixels so they stay sharp. */
const crisp = (value: number) => Math.round(value) + 0.5;

export function drawPaper(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);
}

/** Grid lines, in screen space. */
export function drawGrid(ctx: CanvasRenderingContext2D, camera: Camera, steps: GridSteps, width: number, height: number): void {
  const view = camera.getVisibleBounds();
  const lines = (step: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = Math.ceil(view.minX / step); i * step <= view.maxX; i++) {
      const x = crisp(camera.worldToScreen({ x: i * step, y: 0 }).x);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let i = Math.ceil(view.minY / step); i * step <= view.maxY; i++) {
      const y = crisp(camera.worldToScreen({ x: 0, y: i * step }).y);
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  };
  lines(steps.minor, 'rgba(70,55,35,0.07)');
  lines(steps.major, 'rgba(70,55,35,0.15)');

  const origin = camera.worldToScreen({ x: 0, y: 0 });
  ctx.strokeStyle = 'rgba(45,106,79,0.35)';
  ctx.beginPath();
  ctx.moveTo(crisp(origin.x), 0);
  ctx.lineTo(crisp(origin.x), height);
  ctx.moveTo(0, crisp(origin.y));
  ctx.lineTo(width, crisp(origin.y));
  ctx.stroke();
}

function rulerLabel(meters: number, unit: DisplayUnit): string {
  if (unit === 'ft-in') {
    const inches = Math.round(Math.abs(meters) * 39.3701);
    const text = inches % 12 ? `${Math.floor(inches / 12)}'${inches % 12}"` : `${inches / 12}'`;
    return meters < 0 ? `-${text}` : text;
  }
  // At most two decimals, without trailing zeros.
  return String(Math.round(metersToUnit(meters, unit) * 100) / 100 + 0);
}

/** Rulers along the top and left edges, with the cursor and the selection marked on them. */
export function drawRulers(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  steps: GridSteps,
  unit: DisplayUnit,
  size: { width: number; height: number },
  cursor: Point | null,
  selection: Rect | null,
): void {
  const ppm = camera.getPixelsPerMeter();
  const spacing = 64;
  const ladder = isImperial(unit) ? [1, 2, 5, 10, 25, 50, 100, 200, 500] : [1, 2, 5, 10, 20, 50, 100, 200, 500];
  const major = steps.major * (ladder.find((n) => n * steps.major * ppm >= spacing) ?? 1000);
  const view = camera.getVisibleBounds();

  ctx.save();
  ctx.fillStyle = RULER_PAPER;
  ctx.fillRect(0, 0, size.width, RULER_SIZE);
  ctx.fillRect(0, 0, RULER_SIZE, size.height);

  if (selection) {
    const from = camera.worldToScreen(selection);
    const to = camera.worldToScreen({ x: selection.x + selection.width, y: selection.y + selection.height });
    ctx.fillStyle = 'rgba(45,106,79,0.16)';
    ctx.fillRect(from.x, 0, to.x - from.x, RULER_SIZE);
    ctx.fillRect(0, from.y, RULER_SIZE, to.y - from.y);
  }

  ctx.font = `10px ${LABEL_FONT}`;
  ctx.fillStyle = RULER_TEXT;
  ctx.strokeStyle = RULER_LINE;
  ctx.lineWidth = 1;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const parts = 10;
  const subdivision = major / parts;
  ctx.beginPath();
  for (let i = Math.floor(view.minX / subdivision); i * subdivision <= view.maxX; i++) {
    const x = crisp(camera.worldToScreen({ x: i * subdivision, y: 0 }).x);
    ctx.moveTo(x, RULER_SIZE);
    ctx.lineTo(x, i % parts === 0 ? 2 : i % (parts / 2) === 0 ? RULER_SIZE - 7 : RULER_SIZE - 4);
    if (i % parts === 0) ctx.fillText(rulerLabel(i * subdivision, unit), x + 3, 8);
  }
  for (let i = Math.floor(view.minY / subdivision); i * subdivision <= view.maxY; i++) {
    const y = crisp(camera.worldToScreen({ x: 0, y: i * subdivision }).y);
    ctx.moveTo(RULER_SIZE, y);
    ctx.lineTo(i % parts === 0 ? 2 : i % (parts / 2) === 0 ? RULER_SIZE - 7 : RULER_SIZE - 4, y);
    if (i % parts === 0) {
      ctx.save();
      ctx.translate(8, y - 3);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(rulerLabel(i * subdivision, unit), 0, 0);
      ctx.restore();
    }
  }
  ctx.moveTo(0, RULER_SIZE - 0.5);
  ctx.lineTo(size.width, RULER_SIZE - 0.5);
  ctx.moveTo(RULER_SIZE - 0.5, 0);
  ctx.lineTo(RULER_SIZE - 0.5, size.height);
  ctx.stroke();

  if (cursor) {
    const at = camera.worldToScreen(cursor);
    ctx.strokeStyle = ACCENT;
    ctx.beginPath();
    ctx.moveTo(crisp(at.x), 0);
    ctx.lineTo(crisp(at.x), RULER_SIZE);
    ctx.moveTo(0, crisp(at.y));
    ctx.lineTo(RULER_SIZE, crisp(at.y));
    ctx.stroke();
  }

  ctx.fillStyle = RULER_PAPER;
  ctx.fillRect(0, 0, RULER_SIZE - 1, RULER_SIZE - 1);
  ctx.restore();
}

import type { Point } from '@/types/geometry';
import type { AnyElement } from '@/types/elements';
import type { Camera } from '@/renderer/camera';
import type { Elements } from '@/engine/geometry/floor-edits';
import type { SnapHit } from '@/engine/snapping/object-snap';
import type { Readout, ToolPreview } from '@/tools/base-tool';
import { getElementOutline } from '@/engine/geometry/element-geometry';
import { wallToPolygon } from '@/engine/geometry/wall-thickness';
import { interiorPoint } from '@/engine/geometry/room-sync';
import { getHandles } from '@/tools/handles';
import {
  drawDimension, drawFurniture, getArchLineDash, inOpeningFrame, LABEL_FONT,
} from '@/renderer/view-renderers/plan-renderer';
import { drawDoor, drawShape, drawStair, drawWindow } from '@/renderer/view-renderers/plan-symbols';
import { formatAreaInUnit } from '@/utils/units';
import type { DisplayUnit } from '@/utils/units';

const ACCENT = '#2d6a4f';
const TERRACOTTA = '#b85c38';
const DANGER = '#c0392b';

function trace(ctx: CanvasRenderingContext2D, camera: Camera, points: Point[], closed: boolean): void {
  ctx.beginPath();
  points.forEach((point, i) => {
    const { x, y } = camera.worldToScreen(point);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  if (closed) ctx.closePath();
}

/** Outline an element in screen space. */
function outline(ctx: CanvasRenderingContext2D, camera: Camera, el: AnyElement, elements: Elements): void {
  const points = getElementOutline(el, elements);
  if (points.length) trace(ctx, camera, points, points.length > 2);
}

export function drawHover(ctx: CanvasRenderingContext2D, camera: Camera, el: AnyElement, elements: Elements): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(45,106,79,0.65)';
  ctx.lineWidth = 1.5;
  outline(ctx, camera, el, elements);
  ctx.stroke();
  ctx.restore();
}

export function drawSelection(
  ctx: CanvasRenderingContext2D, camera: Camera, selection: AnyElement[], elements: Elements, showHandles: boolean,
): void {
  ctx.save();
  for (const el of selection) {
    outline(ctx, camera, el, elements);
    ctx.strokeStyle = el.locked ? TERRACOTTA : ACCENT;
    ctx.lineWidth = 1.5;
    ctx.setLineDash(el.locked || !el.visible ? [4, 3] : []);
    if (el.type !== 'room') {
      ctx.fillStyle = 'rgba(45,106,79,0.08)';
      ctx.fill();
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const [only] = selection;
  if (showHandles && selection.length === 1) {
    const handles = getHandles(only, elements, camera.getPixelsPerMeter());
    const rotate = handles.find((handle) => handle.kind === 'rotate');
    if (rotate) {
      const corners = getElementOutline(only, elements);
      trace(ctx, camera, [{ x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 }, rotate.point], false);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.5;
    for (const handle of handles) {
      const { x, y } = camera.worldToScreen(handle.point);
      ctx.beginPath();
      if (handle.kind === 'rotate' || handle.kind === 'offset') ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      else ctx.rect(x - 3.5, y - 3.5, 7, 7);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Draw what the active tool is about to add. */
export function drawPreview(
  ctx: CanvasRenderingContext2D, camera: Camera, preview: ToolPreview, elements: Elements, unit: DisplayUnit,
): void {
  const ppm = camera.getPixelsPerMeter();
  const pixel = 1 / ppm;
  /** Run a drawing in meters, faded so it reads as not placed yet. */
  const inWorld = (draw: () => void) => {
    ctx.save();
    camera.applyTransform(ctx);
    ctx.globalAlpha = 0.75;
    draw();
    ctx.restore();
  };
  const placed = (at: { position: Point; rotation: number }, draw: () => void) => inWorld(() => {
    ctx.translate(at.position.x, at.position.y);
    ctx.rotate((at.rotation * Math.PI) / 180);
    draw();
  });

  ctx.save();
  switch (preview.type) {
    case 'wall':
      ctx.fillStyle = 'rgba(45,106,79,0.16)';
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.5;
      for (const { start, end } of preview.segments) {
        if (Math.hypot(end.x - start.x, end.y - start.y) < 1e-6) continue;
        trace(ctx, camera, wallToPolygon({ start, end, thickness: preview.thickness }), true);
        ctx.fill();
        ctx.stroke();
      }
      break;
    case 'archline': {
      const style = getArchLineDash(preview.lineStyle);
      inWorld(() => {
        ctx.strokeStyle = style.color;
        ctx.lineWidth = Math.max(style.lineWidth, pixel);
        ctx.setLineDash(style.dash.map((part) => part * Math.max(1, 60 * pixel)));
        ctx.beginPath();
        ctx.moveTo(preview.start.x, preview.start.y);
        ctx.lineTo(preview.end.x, preview.end.y);
        ctx.stroke();
      });
      break;
    }
    case 'dimension':
      inWorld(() => drawDimension(ctx, preview, unit, ppm, 1, ACCENT));
      break;
    case 'measure':
      trace(ctx, camera, preview.points, preview.closed);
      if (preview.closed) {
        ctx.fillStyle = 'rgba(184,92,56,0.12)';
        ctx.fill();
      }
      ctx.strokeStyle = TERRACOTTA;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = TERRACOTTA;
      for (const point of preview.points) {
        const { x, y } = camera.worldToScreen(point);
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'door':
    case 'window': {
      const wall = elements[preview.wallId];
      if (wall?.type !== 'wall') break;
      inWorld(() => inOpeningFrame(ctx, wall, preview.position, () => {
        ctx.fillStyle = '#faf8f4';
        ctx.fillRect(-preview.symbol.width / 2, -wall.thickness / 2, preview.symbol.width, wall.thickness);
        if (preview.type === 'door') drawDoor(ctx, preview.symbol, wall.thickness, ACCENT, pixel);
        else drawWindow(ctx, preview.symbol, wall.thickness, ACCENT, pixel);
      }));
      break;
    }
    case 'stamp':
      inWorld(() => drawFurniture(ctx, preview.item));
      break;
    case 'stair':
      placed(preview.at, () => drawStair(ctx, preview.symbol, ACCENT, pixel));
      break;
    case 'shape':
      placed(preview.at, () => drawShape(ctx, preview.symbol, pixel));
      break;
    case 'room': {
      trace(ctx, camera, preview.polygon, true);
      ctx.fillStyle = 'rgba(45,106,79,0.14)';
      ctx.fill();
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      // A room that exists already shows its own area.
      if (preview.taken) break;
      const { x, y } = camera.worldToScreen(interiorPoint(preview.polygon));
      ctx.fillStyle = ACCENT;
      ctx.font = `600 13px ${LABEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatAreaInUnit(preview.area, unit), x, y);
      break;
    }
    case 'marquee': {
      const a = camera.worldToScreen(preview.start);
      const b = camera.worldToScreen(preview.end);
      const color = preview.crossing ? '184,92,56' : '45,106,79';
      ctx.fillStyle = `rgba(${color},0.08)`;
      ctx.strokeStyle = `rgba(${color},0.9)`;
      ctx.lineWidth = 1;
      if (preview.crossing) ctx.setLineDash([5, 4]);
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeRect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, Math.round(b.x - a.x), Math.round(b.y - a.y));
      break;
    }
    case 'erase':
      ctx.strokeStyle = DANGER;
      ctx.fillStyle = 'rgba(192,57,43,0.14)';
      ctx.lineWidth = 2;
      for (const id of preview.ids) {
        const el = elements[id];
        if (!el) continue;
        outline(ctx, camera, el, elements);
        ctx.fill();
        ctx.stroke();
      }
      break;
  }
  ctx.restore();
}

/** Alignment lines plus a small marker whose form says what the cursor caught. */
export function drawSnap(ctx: CanvasRenderingContext2D, camera: Camera, snap: SnapHit): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(184,92,56,0.75)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  for (const guide of snap.guides) {
    trace(ctx, camera, [guide.start, guide.end], false);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const { x, y } = camera.worldToScreen(snap.point);
  ctx.strokeStyle = TERRACOTTA;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  switch (snap.kind) {
    case 'endpoint':
    case 'corner':
      ctx.rect(x - 4.5, y - 4.5, 9, 9);
      break;
    case 'midpoint':
      ctx.moveTo(x, y - 5.5);
      ctx.lineTo(x + 5.5, y + 4.5);
      ctx.lineTo(x - 5.5, y + 4.5);
      ctx.closePath();
      break;
    case 'center':
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      break;
    case 'intersection':
      ctx.moveTo(x - 5, y - 5);
      ctx.lineTo(x + 5, y + 5);
      ctx.moveTo(x + 5, y - 5);
      ctx.lineTo(x - 5, y + 5);
      break;
    case 'perpendicular':
      ctx.moveTo(x - 5, y - 6);
      ctx.lineTo(x - 5, y + 5);
      ctx.lineTo(x + 6, y + 5);
      ctx.moveTo(x - 5, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + 5);
      break;
    case 'wall':
      ctx.moveTo(x, y - 5.5);
      ctx.lineTo(x + 5.5, y);
      ctx.lineTo(x, y + 5.5);
      ctx.lineTo(x - 5.5, y);
      ctx.closePath();
      break;
    case 'none':
      ctx.restore();
      return;
    default:
      ctx.fillStyle = TERRACOTTA;
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
  }
  if (snap.kind !== 'intersection' && snap.kind !== 'perpendicular') ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Live measurements in a small card beside the cursor, kept inside the view. */
export function drawReadout(
  ctx: CanvasRenderingContext2D, camera: Camera, readout: Readout, view: { width: number; height: number },
): void {
  if (!readout.fields.length) return;
  const at = camera.worldToScreen(readout.at);
  const lineHeight = 18;
  const padding = 8;
  ctx.save();
  ctx.textBaseline = 'middle';
  const labelFont = `11px ${LABEL_FONT}`;
  const valueFont = `600 12px ${LABEL_FONT}`;
  ctx.font = labelFont;
  const labels = Math.max(...readout.fields.map((field) => ctx.measureText(field.label).width));
  ctx.font = valueFont;
  const values = Math.max(...readout.fields.map((field) => ctx.measureText(field.value).width));
  const width = labels + values + padding * 2 + 12;
  const height = readout.fields.length * lineHeight + padding;
  const x = at.x + 18 + width > view.width - 6 ? at.x - 18 - width : at.x + 18;
  const y = at.y + 18 + height > view.height - 6 ? at.y - 18 - height : at.y + 18;

  ctx.fillStyle = 'rgba(38,36,33,0.92)';
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 6);
  ctx.fill();
  readout.fields.forEach((field, i) => {
    const middle = y + padding / 2 + lineHeight * (i + 0.5);
    if (field.active) {
      ctx.fillStyle = 'rgba(149,213,178,0.25)';
      ctx.fillRect(x + padding + labels + 8, middle - 8, values + 8, 16);
    }
    ctx.font = labelFont;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c9c2b8';
    ctx.fillText(field.label, x + padding, middle);
    ctx.font = valueFont;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(field.value, x + width - padding, middle);
  });
  ctx.restore();
}

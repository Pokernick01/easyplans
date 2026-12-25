import type { Rect } from '@/types/geometry';
import type { FacadeDirection, PaperSize } from '@/types/project';
import type { AnyElement } from '@/types/elements';
import { getBounds } from '@/engine/geometry/element-geometry';
import { isImperial } from '@/engine/snapping/grid';
import { drawCompass } from '@/renderer/view-renderers/orientation-overlay';
import { LABEL_FONT, renderPlanScene, toRenderData } from '@/renderer/view-renderers/plan-renderer';
import type { PlanRenderData } from '@/renderer/view-renderers/plan-renderer';
import type { DisplayUnit } from '@/utils/units';
import { t } from '@/utils/i18n';

/** A printed page. Everything on it is measured in millimeters of paper. */

export type Orientation = 'landscape' | 'portrait';

const PAPERS: Record<PaperSize, [number, number]> = { A4: [210, 297], A3: [297, 420], Letter: [215.9, 279.4] };
const MARGIN = 10;
const PADDING = 5;
const BAND = 22;
const SCALE_BAR_BAND = 9;
/** Millimeters per screen pixel, so notes print at the size they have on screen. */
export const MM_PER_PIXEL = 25.4 / 96;
export const STANDARD_SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000];

export interface SheetOptions {
  paperSize: PaperSize;
  orientation: Orientation;
  /** Frame with a title block along the bottom. */
  titleBlock: boolean;
  compass: boolean;
  /** Leave out the paper, the frame and the scale bar. */
  transparent: boolean;
}

export interface SheetText { projectName: string; author: string; date: string; floorName: string }

export interface SheetLayout {
  page: { width: number; height: number };
  /** Room left for the drawing. */
  area: Rect;
  /** Strip under the drawing for the title block, the compass and the scale bar. */
  band: Rect | null;
}

export function layoutSheet({ paperSize, orientation, titleBlock, compass, transparent }: SheetOptions): SheetLayout {
  const [short, long] = PAPERS[paperSize];
  const page = orientation === 'landscape' ? { width: long, height: short } : { width: short, height: long };
  const width = page.width - 2 * MARGIN;
  const bandHeight = transparent ? (compass ? BAND : 0) : titleBlock || compass ? BAND : SCALE_BAR_BAND;
  return {
    page,
    area: {
      x: MARGIN + PADDING, y: MARGIN + PADDING,
      width: width - 2 * PADDING, height: page.height - 2 * MARGIN - bandHeight - 2 * PADDING,
    },
    band: bandHeight ? { x: MARGIN, y: page.height - MARGIN - bandHeight, width, height: bandHeight } : null,
  };
}

/** Millimeters of paper per meter for a scale such as "1:100", or null when it is not one. */
export function getPrintScale(scale: string): number | null {
  const ratio = /^1:(\d+(?:\.\d+)?)$/.exec(scale.trim());
  const denominator = ratio ? Number(ratio[1]) : 0;
  return denominator > 0 && Number.isFinite(denominator) ? 1000 / denominator : null;
}

export interface PlanDrawing { data: PlanRenderData; bounds: Rect; displayUnit: DisplayUnit; showDimensions: boolean }

/** Collect what is visible on a floor, or null when there is nothing to print. */
export function collectDrawing(elements: Record<string, AnyElement>, displayUnit: DisplayUnit, showDimensions: boolean): PlanDrawing | null {
  const visible = Object.values(elements).filter((el) => el.visible && (showDimensions || el.type !== 'dimension'));
  const bounds = getBounds(visible, elements);
  return bounds && { data: toRenderData(visible), bounds, displayUnit, showDimensions };
}

export function fitsAt({ bounds }: PlanDrawing, { area }: SheetLayout, mmPerMeter: number): boolean {
  return bounds.width * mmPerMeter <= area.width + 0.01 && bounds.height * mmPerMeter <= area.height + 0.01;
}

/** The largest usual scale at which every drawing fits the page. */
export function suggestScale(drawings: PlanDrawing[], layout: SheetLayout): string | null {
  const denominator = STANDARD_SCALES.find((scale) => drawings.every((drawing) => fitsAt(drawing, layout, 1000 / scale)));
  return denominator ? `1:${denominator}` : null;
}

function fillingScale({ bounds }: PlanDrawing, { area }: SheetLayout): number {
  return Math.min(area.width / Math.max(bounds.width, 0.1), area.height / Math.max(bounds.height, 0.1), 200);
}

/** Text sized in millimeters. Browsers round tiny fonts, so it is set large and scaled down. */
function note(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number,
  { weight = 400, color = '#2c2c2c', align = 'left', width }: { weight?: number; color?: string; align?: CanvasTextAlign; width?: number } = {},
): void {
  ctx.save();
  ctx.font = `${weight} 100px ${LABEL_FONT}`;
  let shown = text;
  let height = size;
  if (width) {
    // Long names shrink a little before they are cut.
    height = Math.max(size * 0.72, Math.min(size, (size * width) / ((ctx.measureText(text).width * size) / 100)));
    while (shown.length > 1 && (ctx.measureText(shown).width * height) / 100 > width + 0.01) shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  }
  ctx.translate(x, y);
  ctx.scale(height / 100, height / 100);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(shown, 0, 0);
  ctx.restore();
}

function drawScaleBar(ctx: CanvasRenderingContext2D, x: number, y: number, room: number, mmPerMeter: number, unit: DisplayUnit): void {
  const imperial = isImperial(unit);
  const mmPerUnit = imperial ? mmPerMeter * 0.3048 : mmPerMeter;
  const target = Math.min(room, 60) / 4;
  const step = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((size) => size * mmPerUnit <= target);
  if (!step) return;
  const length = step * mmPerUnit;
  ctx.lineWidth = 0.2;
  ctx.strokeStyle = '#2c2c2c';
  ctx.setLineDash([]);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#2c2c2c';
    ctx.fillRect(x + i * length, y, length, 1.4);
    ctx.strokeRect(x + i * length, y, length, 1.4);
  }
  for (const i of [0, 2, 4]) {
    const label = `${Number((i * step).toFixed(2))}${i === 4 ? (imperial ? ' ft' : ' m') : ''}`;
    note(ctx, label, x + i * length, y + 4.4, 2.3, { align: i ? 'center' : 'left' });
  }
}

function drawTitleBlock(ctx: CanvasRenderingContext2D, band: Rect, text: SheetText, scale: string, compass: boolean, bar: number | null, unit: DisplayUnit, unitNote: string): void {
  const end = band.x + band.width - (compass ? BAND + 4 : 0);
  const width = end - band.x;
  const columns = [
    { label: 'sheet.project', value: text.projectName, share: 0.3, weight: 600, size: 4.4 },
    { label: 'sheet.floor', value: text.floorName, share: 0.17, weight: 400, size: 3.4 },
    { label: 'sheet.author', value: text.author, share: 0.18, weight: 400, size: 3.4 },
    { label: 'sheet.date', value: text.date, share: 0.12, weight: 400, size: 3.4 },
    { label: 'sheet.scale', value: scale, share: 0.23, weight: 600, size: 3.8 },
  ];
  ctx.strokeStyle = '#2c2c2c';
  ctx.setLineDash([]);
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(band.x, band.y);
  ctx.lineTo(band.x + band.width, band.y);
  ctx.stroke();
  let x = band.x;
  for (const { label, value, share, weight, size } of columns) {
    const column = width * share;
    if (x > band.x) {
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.moveTo(x, band.y);
      ctx.lineTo(x, band.y + band.height);
      ctx.stroke();
    }
    note(ctx, t(label), x + 3, band.y + 5, 2.2, { color: '#6b6560', width: column - 6 });
    if (value) note(ctx, value, x + 3, band.y + 11.5, size, { weight, width: column - 6 });
    x += column;
  }
  if (unitNote) note(ctx, unitNote, x - 3, band.y + 11.5, 2.4, { align: 'right', color: '#6b6560' });
  if (bar) drawScaleBar(ctx, x - width * 0.23 + 3, band.y + 14.5, width * 0.23 - 10, bar, unit);
  if (compass) {
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.moveTo(end, band.y);
    ctx.lineTo(end, band.y + band.height);
    ctx.stroke();
  }
}

export interface Sheet {
  options: SheetOptions;
  text: SheetText;
  /** The plan to draw, or a picture of the 3D view. */
  content: PlanDrawing | HTMLCanvasElement;
  /** A scale such as "1:100", or null to fill the page. */
  scale: string | null;
  frontDirection: FacadeDirection;
  northAngle: number;
}

const isPicture = (content: Sheet['content']): content is HTMLCanvasElement => 'getContext' in content;

/** Draw a page. `onLayer` hears the name of each group of shapes before it is drawn. */
export function drawSheet(ctx: CanvasRenderingContext2D, sheet: Sheet, onLayer?: (layer: string) => void): void {
  const { options, content, text } = sheet;
  const layout = layoutSheet(options);
  const { page, area, band } = layout;
  const picture = isPicture(content);

  onLayer?.('sheet');
  if (!options.transparent) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, page.width, page.height);
  }

  let mmPerMeter: number | null = null;
  if (picture) {
    const fit = Math.min(area.width / content.width, area.height / content.height);
    const width = content.width * fit;
    const height = content.height * fit;
    ctx.drawImage(content, area.x + (area.width - width) / 2, area.y + (area.height - height) / 2, width, height);
  } else {
    mmPerMeter = (sheet.scale && getPrintScale(sheet.scale)) || fillingScale(content, layout);
    const { bounds } = content;
    ctx.save();
    ctx.translate(
      area.x + (area.width - bounds.width * mmPerMeter) / 2 - bounds.x * mmPerMeter,
      area.y + (area.height - bounds.height * mmPerMeter) / 2 - bounds.y * mmPerMeter,
    );
    ctx.scale(mmPerMeter, mmPerMeter);
    renderPlanScene(ctx, content.data, {
      displayUnit: content.displayUnit, pixelsPerMeter: mmPerMeter, showDimensions: content.showDimensions, uiScale: MM_PER_PIXEL, onLayer,
    });
    ctx.restore();
  }

  onLayer?.('sheet');
  const unit = picture ? 'm' : content.displayUnit;
  // Metric dimensions are written without their unit, so the sheet has to say it.
  const dimensioned = !picture && content.showDimensions && content.data.dimensions.some((dim) => dim.visible);
  const unitNote = dimensioned && !isImperial(unit) ? `${t('sheet.dimensionsIn')} ${unit}` : '';
  if (!options.transparent && options.titleBlock) {
    ctx.strokeStyle = '#2c2c2c';
    ctx.setLineDash([]);
    ctx.lineWidth = 0.5;
    ctx.strokeRect(MARGIN, MARGIN, page.width - 2 * MARGIN, page.height - 2 * MARGIN);
    if (band) drawTitleBlock(ctx, band, text, (!picture && sheet.scale) || t('dialog.notToScale'), options.compass, mmPerMeter, unit, unitNote);
  } else if (!options.transparent && band && mmPerMeter) {
    drawScaleBar(ctx, band.x + PADDING, band.y + band.height - 6, 60, mmPerMeter, unit);
    if (unitNote) note(ctx, unitNote, band.x + PADDING + 70, band.y + band.height - 4.6, 2.4, { color: '#6b6560' });
  }
  if (options.compass && band) {
    drawCompass(ctx, band.x + band.width - BAND / 2 - 2, band.y + BAND / 2, sheet.frontDirection, sheet.northAngle, (BAND - 1) / 92);
  }
}

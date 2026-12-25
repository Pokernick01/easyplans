import type { AnyElement } from '@/types/elements';
import { renderPlanScene } from '@/renderer/view-renderers/plan-renderer';
import { t } from '@/utils/i18n';
import { drawSheet, getPrintScale, layoutSheet, MM_PER_PIXEL } from './sheet';
import type { PlanDrawing, Sheet } from './sheet';
import { VectorContext } from './vector-context';
import { toDXF } from './dxf-export';
import { toPDF } from './pdf-export';
import { toSVG } from './svg-export';

export type ExportFormat = 'PDF' | 'PNG' | 'SVG' | 'DXF';

const PNG_DPI = 300;

function record(sheet: Sheet): VectorContext {
  const vector = new VectorContext();
  drawSheet(vector.canvas2d, sheet, (layer) => { vector.layer = layer; });
  return vector;
}

async function toPNG(sheet: Sheet): Promise<Blob> {
  const { page } = layoutSheet(sheet.options);
  const pixelsPerMM = PNG_DPI / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.width * pixelsPerMM);
  canvas.height = Math.round(page.height * pixelsPerMM);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context for the image');
  ctx.scale(pixelsPerMM, pixelsPerMM);
  drawSheet(ctx, sheet);
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('The image could not be encoded');
  return blob;
}

const LAYERS: Array<AnyElement['type']> = ['wall', 'door', 'window', 'room', 'stair', 'furniture', 'shape', 'dimension', 'text', 'archline'];

/** The plan in meters. The scale only decides how large the notes are. */
export function drawingToDXF(drawing: PlanDrawing, scale: string): string {
  const vector = new VectorContext();
  renderPlanScene(vector.canvas2d, drawing.data, {
    displayUnit: drawing.displayUnit,
    pixelsPerMeter: getPrintScale(scale) ?? 10,
    showDimensions: drawing.showDimensions,
    uiScale: MM_PER_PIXEL,
    onLayer: (layer) => { vector.layer = layer; },
  });
  return toDXF(vector, Object.fromEntries(LAYERS.map((layer) => [layer, t(`layer.${layer}`)])));
}

/** Make the file for a format. Only PDF takes more than one page. */
export async function exportSheets(format: Exclude<ExportFormat, 'DXF'>, sheets: Sheet[], language: 'en' | 'es'): Promise<Blob> {
  const [first] = sheets;
  // Text is measured while the pages are laid out, so its font has to be ready.
  await document.fonts?.ready;
  if (format === 'PNG') return toPNG(first);
  const { page } = layoutSheet(first.options);
  if (format === 'SVG') return new Blob([toSVG(record(first), page, first.text.projectName)], { type: 'image/svg+xml' });
  return toPDF(sheets.map(record), page, { title: first.text.projectName, author: first.text.author, language });
}

/** Today in the project's language, for the title block. */
export function sheetDate(language: 'en' | 'es'): string {
  return new Date().toLocaleDateString(language === 'es' ? 'es-MX' : 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

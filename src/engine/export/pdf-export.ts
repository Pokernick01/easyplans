import type { jsPDF } from 'jspdf';

// ---------------------------------------------------------------------------
// PDF Export
// ---------------------------------------------------------------------------

export interface PDFExportOptions {
  /** Paper size. */
  paperSize: 'A4' | 'A3' | 'Letter';
  /** Project name displayed in the title block. */
  projectName: string;
  /** Author name displayed in the title block. */
  author: string;
  /** Scale string (e.g. "1:100") displayed in the title block. */
  scale: string;
  mmPerMeter: number | null;
  includeTitleBlock: boolean;
  /** Date string displayed in the title block. */
  date: string;
  /** Page orientation. */
  orientation: 'portrait' | 'landscape';
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TITLE_BLOCK_HEIGHT_MM = 20; // mm
const BORDER_MARGIN_MM = 10; // mm
const DPI = 300; // target resolution for the raster content
const MM_PER_INCH = 25.4;

// ---------------------------------------------------------------------------
// Paper dimensions (mm)
// ---------------------------------------------------------------------------

function getPaperDimensions(
  paperSize: 'A4' | 'A3' | 'Letter',
  orientation: 'portrait' | 'landscape',
): { width: number; height: number } {
  let w: number;
  let h: number;

  switch (paperSize) {
    case 'A4':
      w = 210;
      h = 297;
      break;
    case 'A3':
      w = 297;
      h = 420;
      break;
    case 'Letter':
      w = 215.9;
      h = 279.4;
      break;
  }

  if (orientation === 'landscape') {
    return { width: h, height: w };
  }
  return { width: w, height: h };
}

export function getPrintScale(scale: string): number | null {
  const ratio = /^1:(\d+(?:\.\d+)?)$/.exec(scale.trim());
  const denominator = ratio ? Number(ratio[1]) : 0;
  return Number.isFinite(denominator) && denominator > 0 ? 1000 / denominator : null;
}

export function getPDFLayout(options: Pick<PDFExportOptions, 'paperSize' | 'orientation' | 'includeTitleBlock' | 'mmPerMeter'>) {
  const page = getPaperDimensions(options.paperSize, options.orientation);
  const x = BORDER_MARGIN_MM + 2;
  const y = BORDER_MARGIN_MM + 2;
  const titleHeight = options.includeTitleBlock ? TITLE_BLOCK_HEIGHT_MM : 0;
  const scaleHeight = options.mmPerMeter ? 10 : 0;
  const width = page.width - 2 * x;
  const height = page.height - 2 * y - titleHeight - scaleHeight;
  return { page, x, y, width, height, pixelsPerMM: DPI / MM_PER_INCH };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Draw a scale bar onto the PDF page.
 * Shows 1-meter increments.
 */
function drawScaleBar(
  doc: jsPDF,
  x: number,
  y: number,
  scaleFactor: number,
  segments: number,
): void {
  const segmentWidthMM = scaleFactor; // 1 meter in mm at the given scale

  doc.setDrawColor(51, 51, 51);
  doc.setLineWidth(0.3);

  for (let i = 0; i < segments; i++) {
    const sx = x + i * segmentWidthMM;

    // Alternating black/white fills
    if (i % 2 === 0) {
      doc.setFillColor(51, 51, 51);
    } else {
      doc.setFillColor(255, 255, 255);
    }

    doc.rect(sx, y, segmentWidthMM, 3, 'FD');

    // Label
    doc.setFontSize(6);
    doc.setTextColor(51, 51, 51);
    doc.text(`${i}`, sx, y + 5.5);
  }

  // End label
  doc.text(`${segments} m`, x + segments * segmentWidthMM, y + 5.5);
}

/**
 * Draw the title block at the bottom of the page.
 */
function drawTitleBlock(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  options: PDFExportOptions,
): void {
  const blockX = BORDER_MARGIN_MM;
  const blockY = pageHeight - BORDER_MARGIN_MM - TITLE_BLOCK_HEIGHT_MM;
  const blockWidth = pageWidth - BORDER_MARGIN_MM * 2;

  // Block border
  doc.setDrawColor(51, 51, 51);
  doc.setLineWidth(0.5);
  doc.rect(blockX, blockY, blockWidth, TITLE_BLOCK_HEIGHT_MM);

  // Column dividers
  const col1 = blockX + blockWidth * 0.35;
  const col2 = blockX + blockWidth * 0.55;
  const col3 = blockX + blockWidth * 0.75;

  doc.setLineWidth(0.2);
  doc.line(col1, blockY, col1, blockY + TITLE_BLOCK_HEIGHT_MM);
  doc.line(col2, blockY, col2, blockY + TITLE_BLOCK_HEIGHT_MM);
  doc.line(col3, blockY, col3, blockY + TITLE_BLOCK_HEIGHT_MM);

  doc.setTextColor(80, 80, 80);

  // Column 1: Project name
  doc.setFontSize(7);
  doc.text('PROJECT', blockX + 3, blockY + 5);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(options.projectName, blockX + 3, blockY + 13);

  // Column 2: Author
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text('AUTHOR', col1 + 3, blockY + 5);
  doc.setFontSize(9);
  doc.text(options.author, col1 + 3, blockY + 13);

  // Column 3: Date
  doc.setFontSize(7);
  doc.text('DATE', col2 + 3, blockY + 5);
  doc.setFontSize(9);
  doc.text(options.date, col2 + 3, blockY + 13);

  // Column 4: Scale
  doc.setFontSize(7);
  doc.text('SCALE', col3 + 3, blockY + 5);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(options.scale, col3 + 3, blockY + 13);
  doc.setFont('helvetica', 'normal');
}

// ---------------------------------------------------------------------------
// Main export function
// ---------------------------------------------------------------------------

/**
 * Export a rendered floor plan (or any view) to a PDF file download.
 *
 * @param renderFn  A callback that draws the plan content onto the provided
 *                  canvas context within the given (width, height) area.
 * @param options   Export options (paper size, metadata for title block).
 */
export async function exportToPDF(
  renderFn: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  options: PDFExportOptions,
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  // --- 1. Create jsPDF instance ---
  const doc = new jsPDF({
    orientation: options.orientation === 'landscape' ? 'l' : 'p',
    unit: 'mm',
    compress: true,
    format: options.paperSize.toLowerCase(),
  });

  const layout = getPDFLayout(options);
  const { width: pageWidth, height: pageHeight } = layout.page;
  const mmPerMeter = options.mmPerMeter;

  // --- 3. Draw page border ---
  doc.setDrawColor(51, 51, 51);
  doc.setLineWidth(0.5);
  doc.rect(
    BORDER_MARGIN_MM,
    BORDER_MARGIN_MM,
    pageWidth - BORDER_MARGIN_MM * 2,
    pageHeight - BORDER_MARGIN_MM * 2,
  );

  if (options.includeTitleBlock) drawTitleBlock(doc, pageWidth, pageHeight, options);

  if (mmPerMeter) {
    const segments = Math.min(5, Math.floor((layout.width - 16) / mmPerMeter));
    if (segments > 0) {
      drawScaleBar(doc, layout.x + 3, layout.y + layout.height + 2, mmPerMeter, segments);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(layout.width * layout.pixelsPerMM);
  canvas.height = Math.round(layout.height * layout.pixelsPerMM);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // --- 6. Render plan content ---
  renderFn(ctx, canvas.width, canvas.height);

  // Keep the same pixels-per-millimeter conversion used by the plan renderer.
  doc.addImage(
    canvas, 'PNG', layout.x, layout.y,
    canvas.width / layout.pixelsPerMM, canvas.height / layout.pixelsPerMM,
    undefined, 'FAST',
  );

  // --- 8. Save PDF ---
  const safeName = options.projectName.replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_').slice(0, 200) || 'project';
  const filename = `${safeName}.pdf`;
  doc.save(filename);
}

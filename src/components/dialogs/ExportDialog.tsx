import { useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '@/store/project-store.ts';
import { useUIStore } from '@/store/ui-store.ts';
import { useTranslation } from '@/utils/i18n.ts';
import type { DisplayUnit } from '@/utils/units.ts';
import { exportToPNG } from '@/engine/export/png-export.ts';
import { exportToPDF, getPDFLayout, getPrintScale } from '@/engine/export/pdf-export.ts';
import {
  getWalls,
  getDoors,
  getWindows,
  getRooms,
  getFurniture,
  getTexts,
  getDimensions,
  getArchLines,
  getStairs,
  getShapes,
} from '@/store/selectors.ts';
import type { PaperSize } from '@/types/project.ts';
import type { Point } from '@/types/geometry.ts';
import { buildPlanModelFromState } from '@/engine/geometry/plan-model.ts';
import { buildDerivedSceneGeometry, pixelsPerMeterForZoom } from '@/engine/geometry/geometry-engine.ts';
import { captureViewer } from '@/renderer/viewer-capture';
import { renderDerivedScene } from '@/renderer/view-renderers/scene-renderer.ts';
import { renderPlanScene } from '@/renderer/view-renderers/plan-renderer.ts';
import { drawPlanOrientationOverlay } from '@/renderer/view-renderers/orientation-overlay.ts';

// ---------------------------------------------------------------------------
// Export format types
// ---------------------------------------------------------------------------

type ExportFormat = 'PNG' | 'PNG_TRANSPARENT' | 'PDF';

// ---------------------------------------------------------------------------
// Paper size pixel dimensions (landscape, 300 DPI)
// ---------------------------------------------------------------------------

const PAPER_SIZES_PX: Record<PaperSize, { width: number; height: number }> = {
  A4: { width: 3508, height: 2480 },
  A3: { width: 4960, height: 3508 },
  Letter: { width: 3300, height: 2550 },
};

type RenderFn = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
interface PlanDrawing {
  width: number;
  height: number;
  render: (ctx: CanvasRenderingContext2D, width: number, height: number, unitsPerMeter?: number) => void;
}

function buildPlanRenderFn(
  state: ReturnType<typeof useProjectStore.getState>,
  includeDimensions: boolean,
  transparent: boolean,
): PlanDrawing | null {
  const du: DisplayUnit = state.project.displayUnit || 'm';
  const walls = getWalls(state);
  const doors = getDoors(state);
  const windows = getWindows(state);
  const rooms = getRooms(state);
  const furniture = getFurniture(state);
  const texts = getTexts(state);
  const dimensions = getDimensions(state);
  const archLines = getArchLines(state);
  const stairs = getStairs(state);
  const shapes = getShapes(state);

  const allPoints: Point[] = [];
  const includeBox = (origin: Point, rotation: number, x: number, y: number, width: number, height: number) => {
    const angle = rotation * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const px of [x, x + width]) {
      for (const py of [y, y + height]) {
        allPoints.push({ x: origin.x + px * cos - py * sin, y: origin.y + px * sin + py * cos });
      }
    }
  };
  const includeOffset = (start: Point, end: Point, offset: number) => {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return;
    const x = -dy / length * offset;
    const y = dx / length * offset;
    allPoints.push({ x: start.x + x, y: start.y + y }, { x: end.x + x, y: end.y + y });
  };

  for (const wall of walls) {
    if (includeDimensions) includeOffset(wall.start, wall.end, wall.thickness * 1.5 + 0.15);
    const dx = wall.end.x - wall.start.x;
    const dy = wall.end.y - wall.start.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0) {
      const nx = -dy / len * (wall.thickness / 2);
      const ny = dx / len * (wall.thickness / 2);
      allPoints.push(
        { x: wall.start.x + nx, y: wall.start.y + ny },
        { x: wall.start.x - nx, y: wall.start.y - ny },
        { x: wall.end.x + nx, y: wall.end.y + ny },
        { x: wall.end.x - nx, y: wall.end.y - ny },
      );
    } else {
      allPoints.push(wall.start, wall.end);
    }
  }
  for (const room of rooms) {
    for (const pt of room.polygon) {
      allPoints.push(pt);
    }
  }
  for (const f of furniture) {
    const hw = (f.width * f.scale) / 2;
    const hd = (f.depth * f.scale) / 2;
    includeBox(f.position, f.rotation ?? 0, -hw, -hd, hw * 2, hd * 2);
  }
  for (const s of stairs) {
    const sp = s.position as { x?: number; y?: number; point?: Point };
    const sx = sp.x ?? sp.point?.x ?? 0;
    const sy = sp.y ?? sp.point?.y ?? 0;
    includeBox({ x: sx, y: sy }, s.rotation ?? 0, 0, 0, s.width, s.length);
  }
  for (const txt of texts) {
    allPoints.push(txt.position);
  }
  for (const d of dimensions) {
    allPoints.push(d.start, d.end);
    includeOffset(d.start, d.end, d.offset);
  }
  for (const a of archLines) {
    allPoints.push(a.start, a.end);
  }
  for (const sh of shapes) {
    const hw = sh.width / 2;
    const hh = sh.height / 2;
    includeBox(sh.position, sh.rotation ?? 0, -hw, -hh, hw * 2, hh * 2);
  }

  if (allPoints.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const pt of allPoints) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  const PADDING = 1;
  minX -= PADDING;
  minY -= PADDING;
  maxX += PADDING;
  maxY += PADDING;

  const contentWidth = maxX - minX;
  const contentHeight = maxY - minY;

  const render: PlanDrawing['render'] = (ctx, canvasW, canvasH, unitsPerMeter) => {
    const fitScale = unitsPerMeter ?? Math.min(canvasW / contentWidth, canvasH / contentHeight);

    const offsetX = (canvasW - contentWidth * fitScale) / 2;
    const offsetY = (canvasH - contentHeight * fitScale) / 2;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(fitScale, fitScale);
    ctx.translate(-minX, -minY);

    if (!transparent) {
      ctx.fillStyle = '#faf8f4';
      ctx.fillRect(minX, minY, contentWidth, contentHeight);
    }

    renderPlanScene(
      ctx,
      {
        walls,
        doors,
        windows,
        rooms,
        archLines,
        furniture,
        texts,
        dimensions,
        stairs,
        shapes,
      },
      {
        displayUnit: du,
        pixelsPerMeter: fitScale,
        showDimensions: includeDimensions,
      },
    );

    ctx.restore();

    drawPlanOrientationOverlay(
      ctx,
      canvasW,
      canvasH,
      state.project.frontDirection ?? 'north',
      state.project.northAngle ?? 0,
    );
  };
  return { width: contentWidth, height: contentHeight, render };
}

function buildDerivedRenderFn(
  state: ReturnType<typeof useProjectStore.getState>,
  uiState: ReturnType<typeof useUIStore.getState>,
  transparent: boolean,
): RenderFn {
  const snapshot = captureViewer(transparent);
  if (snapshot && snapshot.width && snapshot.height) {
    return (ctx, width, height) => {
      const fit = Math.min(width / snapshot.width, height / snapshot.height);
      const w = snapshot.width * fit;
      const h = snapshot.height * fit;
      ctx.drawImage(snapshot, (width - w) / 2, (height - h) / 2, w, h);
    };
  }
  const model = buildPlanModelFromState(state);
  const scene = buildDerivedSceneGeometry(model, {
    mode: 'isometric',
    facadeDirection: uiState.facadeDirection,
    sectionDirection: uiState.sectionDirection,
    sectionOffset: uiState.sectionOffset,
    isoRotation: uiState.isoRotation,
    isoElevation: uiState.isoElevation,
  });

  return (ctx: CanvasRenderingContext2D, canvasW: number, canvasH: number) => {
    if (scene.kind === 'plan') return;
    renderDerivedScene(
      ctx,
      canvasW,
      canvasH,
      scene,
      pixelsPerMeterForZoom(uiState.zoom),
      model.furniture,
      state.project.frontDirection ?? 'north',
      state.project.northAngle ?? 0,
    );
  };
}

// ---------------------------------------------------------------------------
// ExportDialog
// ---------------------------------------------------------------------------

export function ExportDialog() {
  const setExportDialogOpen = useUIStore((s) => s.setExportDialogOpen);
  const projectName = useProjectStore((s) => s.project.name);
  const projectAuthor = useProjectStore((s) => s.project.author);
  const projectScale = useProjectStore((s) => s.project.scale);
  const viewMode = useUIStore((s) => (s.viewMode === 'isometric' ? 'isometric' : 'plan'));
  const uiShowDimensions = useUIStore((s) => s.showDimensions);
  const projectForPreview = useProjectStore((s) => s.project);
  const t = useTranslation();

  const [paperSize, setPaperSize] = useState<PaperSize>('A4');
  const [format, setFormat] = useState<ExportFormat>('PNG');
  const [includeTitleBlock, setIncludeTitleBlock] = useState(true);
  const [name, setName] = useState(projectName);
  const [author, setAuthor] = useState(projectAuthor);
  const [includeDimensions, setIncludeDimensions] = useState(uiShowDimensions);
  const [pdfScale, setPDFScale] = useState<'exact' | 'fit'>('exact');
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const transparent = format === 'PNG_TRANSPARENT';
  const plan = useMemo(() => viewMode === 'plan'
    ? buildPlanRenderFn({ ...useProjectStore.getState(), project: projectForPreview }, includeDimensions, transparent)
    : null, [projectForPreview, viewMode, includeDimensions, transparent]);
  const exactScale = format === 'PDF' && viewMode === 'plan' && pdfScale === 'exact';
  const mmPerMeter = exactScale ? getPrintScale(projectScale) : null;
  const layout = getPDFLayout({ paperSize, orientation: 'landscape', includeTitleBlock, mmPerMeter });
  const tooLarge = exactScale && (!mmPerMeter || Boolean(plan &&
    (plan.width * mmPerMeter > layout.width || plan.height * mmPerMeter > layout.height)));
  const { x, y, width, height, page, pixelsPerMM } = layout;

  useEffect(() => {
    const canvas = previewRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (tooLarge) return;

    const render = viewMode === 'isometric'
      ? buildDerivedRenderFn(useProjectStore.getState(), useUIStore.getState(), transparent)
      : plan?.render;
    if (format === 'PDF') {
      const fit = Math.min(canvas.width / page.width, canvas.height / page.height);
      ctx.translate((canvas.width - page.width * fit) / 2, (canvas.height - page.height * fit) / 2);
      ctx.strokeStyle = '#d5cfc6';
      ctx.strokeRect(0.5, 0.5, page.width * fit - 1, page.height * fit - 1);
      ctx.translate(x * fit, y * fit);
      render?.(ctx, width * fit, height * fit, mmPerMeter ? mmPerMeter * fit : undefined);
    } else {
      render?.(ctx, canvas.width, canvas.height);
    }
  }, [plan, viewMode, format, transparent, tooLarge, x, y, width, height, page.width, page.height, mmPerMeter]);

  const handleExport = async () => {
    if (tooLarge || exporting) return;
    setExporting(true);
    setExportFailed(false);
    try {
      const render = viewMode === 'isometric'
        ? buildDerivedRenderFn(useProjectStore.getState(), useUIStore.getState(), transparent)
        : plan?.render;
      if (!render) return;

      const date = new Date().toLocaleDateString();
      if (format === 'PDF') {
        await exportToPDF((ctx, w, h) => render(ctx, w, h, mmPerMeter ? mmPerMeter * pixelsPerMM : undefined), {
          paperSize,
          projectName: name,
          author,
          scale: mmPerMeter ? projectScale : t('dialog.notToScale'),
          mmPerMeter,
          includeTitleBlock,
          date,
          orientation: 'landscape',
        });
      } else {
        await exportToPNG(render, {
          ...PAPER_SIZES_PX[paperSize],
          projectName: name,
          author,
          scale: t('dialog.notToScale'),
          date,
          transparent: format === 'PNG_TRANSPARENT',
          includeTitleBlock: format !== 'PNG_TRANSPARENT' && includeTitleBlock,
        });
      }
      setExportDialogOpen(false);
    } catch (error) {
      console.error('Export failed:', error);
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };

  const handleClose = () => {
    setExportDialogOpen(false);
  };

  return (
    <div
      className="ep-dialog-overlay fixed inset-0 z-50 flex items-center justify-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        className="ep-dialog rounded-lg shadow-2xl"
        style={{
          width: 400,
          maxWidth: '90vw',
          maxHeight: 'calc(100dvh - 24px)',
          overflowY: 'auto',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3"
          style={{ borderBottom: '1px solid #d5cfc6' }}
        >
          <h2 id="export-title" className="text-sm font-semibold" style={{ color: '#2c2c2c' }}>
            {t('dialog.export')}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t('dialog.cancel')}
            className="ep-close-btn cursor-pointer"
          >
            {'\u2715'}
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4">
          {/* Paper size */}
          <div>
            <label className="block text-xs mb-2" style={{ color: '#6b6560' }}>
              {t('dialog.paperSize')}
            </label>
            <div className="flex gap-2">
              {(['A4', 'A3', 'Letter'] as PaperSize[]).map((size) => (
                <label
                  key={size}
                  className="flex items-center gap-1.5 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="paperSize"
                    value={size}
                    checked={paperSize === size}
                    onChange={() => setPaperSize(size)}
                    className="accent-cyan-400"
                  />
                  <span className="text-xs" style={{ color: '#2c2c2c' }}>
                    {size}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Format */}
          <div>
            <label className="block text-xs mb-2" style={{ color: '#6b6560' }}>
              {t('dialog.format')}
            </label>
            <div className="flex gap-2">
              {([
                { value: 'PNG' as ExportFormat, label: 'PNG' },
                { value: 'PNG_TRANSPARENT' as ExportFormat, label: t('dialog.pngTransparent') },
                { value: 'PDF' as ExportFormat, label: 'PDF' },
              ]).map(({ value, label }) => (
                <label
                  key={value}
                  className="flex items-center gap-1.5 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="format"
                    value={value}
                    checked={format === value}
                    onChange={() => setFormat(value)}
                    className="accent-cyan-400"
                  />
                  <span className="text-xs" style={{ color: '#2c2c2c' }}>
                    {label}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {format === 'PDF' && viewMode === 'plan' && (
            <fieldset className="flex flex-col gap-2 text-xs">
              <legend className="mb-2">{t('dialog.pdfScale')}</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="pdfScale" checked={pdfScale === 'exact'} onChange={() => setPDFScale('exact')} />
                {t('dialog.exactScale')} {projectScale}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="pdfScale" checked={pdfScale === 'fit'} onChange={() => setPDFScale('fit')} />
                {t('dialog.fitPage')}
              </label>
              {tooLarge && <p role="alert" className="text-[var(--ep-danger)]">{t('dialog.scaleOverflow')}</p>}
            </fieldset>
          )}

          {viewMode === 'plan' && (
            <div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDimensions}
                  onChange={(e) => setIncludeDimensions(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span className="text-xs" style={{ color: '#2c2c2c' }}>
                  {t('dialog.includeDimensions')}
                </span>
              </label>
            </div>
          )}

          <div>
            <label className="block text-xs mb-2" style={{ color: '#6b6560' }}>
              {t('dialog.preview')}
            </label>
            <div
              className="rounded"
              style={{
                border: '1px solid #d5cfc6',
                background: '#ffffff',
                overflow: 'hidden',
              }}
            >
              <canvas
                ref={previewRef}
                width={640}
                height={360}
                style={{
                  width: '100%',
                  height: 180,
                  display: 'block',
                  background: '#ffffff',
                }}
              />
            </div>
            <div className="text-xs mt-1" style={{ color: '#8a8480' }}>
              {t('dialog.previewHint')}
            </div>
          </div>

          {/* Include title block (hidden for transparent) */}
          {format !== 'PNG_TRANSPARENT' && (
            <div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTitleBlock}
                  onChange={(e) => setIncludeTitleBlock(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span className="text-xs" style={{ color: '#2c2c2c' }}>
                  {t('dialog.includeTitleBlock')}
                </span>
              </label>
            </div>
          )}

          {/* Project name */}
          {format !== 'PNG_TRANSPARENT' && includeTitleBlock && (
            <>
              <div>
                <label className="block text-xs mb-1" style={{ color: '#6b6560' }}>
                  {t('dialog.projectName')}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="ep-input w-full text-xs rounded"
                />
              </div>

              <div>
                <label className="block text-xs mb-1" style={{ color: '#6b6560' }}>
                  {t('dialog.author')}
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="ep-input w-full text-xs rounded"
                />
              </div>
            </>
          )}

          {/* Transparent info */}
          {format === 'PNG_TRANSPARENT' && (
            <div className="text-xs px-2 py-1.5 rounded" style={{ background: '#ece8e1', color: '#6b6560' }}>
              {t('dialog.transparentInfo')}
            </div>
          )}
        </div>

        {exportFailed && <p role="alert" className="px-5 pb-3 text-xs text-[var(--ep-danger)]">{t('dialog.exportFailed')}</p>}

        {/* Footer */}
        <div
          className="flex items-center justify-end gap-2 px-5 py-3"
          style={{ borderTop: '1px solid #d5cfc6' }}
        >
          <button
            type="button"
            onClick={handleClose}
            className="ep-btn-secondary cursor-pointer"
          >
            {t('dialog.cancel')}
          </button>
          <button
            type="button"
            onClick={() => { void handleExport(); }}
            disabled={exporting || tooLarge || (viewMode === 'plan' && !plan)}
            className="ep-btn-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t('dialog.export')}
          </button>
        </div>
      </div>
    </div>
  );
}


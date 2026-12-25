import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { basic3DPicture } from '@/components/canvas/basic-3d';
import { CheckField, SelectField, SwitchField } from '@/components/inspector/fields';
import { Dialog } from '@/components/shared/Dialog';
import { drawingToDXF, exportSheets, sheetDate } from '@/engine/export/export-plan';
import type { ExportFormat } from '@/engine/export/export-plan';
import { collectDrawing, drawSheet, fitsAt, getPrintScale, layoutSheet, STANDARD_SCALES, suggestScale } from '@/engine/export/sheet';
import type { Orientation, PlanDrawing, Sheet, SheetOptions } from '@/engine/export/sheet';
import { captureViewer } from '@/renderer/viewer-capture';
import { downloadBlob, toFileName } from '@/store/project-file';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import type { PaperSize } from '@/types/project';
import { useTranslation } from '@/utils/i18n';

const PAPERS: PaperSize[] = ['A4', 'A3', 'Letter'];
const ORIENTATIONS: Orientation[] = ['landscape', 'portrait'];
const FIT = 'fit';

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="ep-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="ep-input" type="text" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function SheetPreview({ sheet, label }: { sheet: Sheet; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { page } = layoutSheet(sheet.options);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const paint = () => {
      const pixelsPerMM = (Math.max(element.clientWidth, 200) * Math.min(window.devicePixelRatio || 1, 2)) / page.width;
      element.width = Math.round(page.width * pixelsPerMM);
      element.height = Math.round(page.height * pixelsPerMM);
      ctx.setTransform(pixelsPerMM, 0, 0, pixelsPerMM, 0, 0);
      drawSheet(ctx, sheet);
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(element);
    return () => observer.disconnect();
  }, [sheet, page.width, page.height]);
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      className={sheet.options.transparent ? 'is-transparent' : ''}
      style={{ aspectRatio: `${page.width} / ${page.height}`, maxWidth: page.width > page.height ? '100%' : '62%' }}
    />
  );
}

export function ExportDialog() {
  const project = useProjectStore((s) => s.project);
  const language = useUIStore((s) => s.language);
  const t = useTranslation();
  const close = () => useUIStore.getState().setExportDialogOpen(false);
  const floorIndex = project.activeFloorIndex;

  // The 3D view is captured once, as it was when the window opened.
  const [picture] = useState(() => (useUIStore.getState().viewMode === 'isometric' ? captureViewer(false) ?? basic3DPicture() : null));
  const formats: ExportFormat[] = picture ? ['PDF', 'PNG'] : ['PDF', 'PNG', 'SVG', 'DXF'];

  const [format, setFormat] = useState<ExportFormat>('PDF');
  const [paperSize, setPaperSize] = useState(project.paperSize ?? 'A4');
  const [dimensions, setDimensions] = useState(() => useUIStore.getState().showDimensions);
  const [titleBlock, setTitleBlock] = useState(true);
  const [compass, setCompass] = useState(true);
  const [transparent, setTransparent] = useState(false);
  const [allFloors, setAllFloors] = useState(false);
  const [scale, setScale] = useState<string>(getPrintScale(project.scale) ? project.scale : FIT);
  const [name, setName] = useState(project.name);
  const [author, setAuthor] = useState(project.author ?? '');
  const [status, setStatus] = useState<'idle' | 'working' | 'failed'>('idle');

  const drawings = useMemo(
    () => project.floors.map((floor) => collectDrawing(floor.elements, project.displayUnit, dimensions)),
    [project.floors, project.displayUnit, dimensions],
  );
  const current = drawings[floorIndex];
  const [orientation, setOrientation] = useState<Orientation>(() => (
    !picture && current && current.bounds.height > current.bounds.width * 1.1 ? 'portrait' : 'landscape'));

  const isDXF = format === 'DXF';
  const clear = format === 'PNG' && transparent && !picture;
  const options = useMemo<SheetOptions>(() => ({
    paperSize,
    orientation,
    titleBlock: titleBlock && !clear && !isDXF,
    compass: compass && !isDXF && !picture,
    transparent: clear || isDXF,
  }), [paperSize, orientation, titleBlock, clear, isDXF, compass, picture]);

  const everyFloor = allFloors && format === 'PDF' && !picture;
  const chosen = useMemo(
    () => (everyFloor ? project.floors.map((_, i) => i) : [floorIndex]).filter((i) => drawings[i]),
    [everyFloor, project.floors, floorIndex, drawings],
  );
  const plans = chosen.map((i) => drawings[i]).filter((drawing): drawing is PlanDrawing => drawing !== null);
  const fixedScale = !picture && !isDXF && scale !== FIT ? scale : null;
  const layout = layoutSheet(options);
  const tooLarge = fixedScale !== null && plans.some((plan) => !fitsAt(plan, layout, getPrintScale(fixedScale)!));
  const suggestion = tooLarge ? suggestScale(plans, layout) : null;
  const empty = !picture && !plans.length;

  const sheetOf = useMemo(() => (index: number, content: Sheet['content']): Sheet => ({
    options,
    content,
    scale: fixedScale,
    text: { projectName: name, author, date: sheetDate(language), floorName: project.floors[index]?.name ?? '' },
    frontDirection: project.frontDirection ?? 'north',
    northAngle: project.northAngle ?? 0,
  }), [options, fixedScale, name, author, language, project]);

  const shown = picture ?? (current || plans[0]);
  const preview = useMemo(() => (shown ? sheetOf(floorIndex, shown) : null), [shown, sheetOf, floorIndex]);

  const scales = [...new Set([...STANDARD_SCALES.map((n) => `1:${n}`), ...(getPrintScale(project.scale) ? [project.scale] : []), ...(scale === FIT ? [] : [scale])])]
    .sort((a, b) => getPrintScale(b)! - getPrintScale(a)!);

  async function runExport() {
    if (status === 'working' || empty || tooLarge) return;
    setStatus('working');
    try {
      const blob = isDXF
        ? new Blob([drawingToDXF(current ?? plans[0], project.scale)], { type: 'image/vnd.dxf' })
        : await exportSheets(format, picture ? [sheetOf(floorIndex, picture)] : chosen.map((i) => sheetOf(i, drawings[i]!)), language);
      const floor = project.floors.length > 1 && !everyFloor ? ` - ${project.floors[floorIndex].name}` : '';
      const fileName = `${toFileName(`${name}${floor}${picture ? ' 3D' : ''}`)}.${format.toLowerCase()}`;
      downloadBlob(blob, fileName);
      useUIStore.getState().notify(`${t('notice.saved')} ${fileName}`, 'success');
      close();
    } catch (error) {
      console.error('Export failed:', error);
      setStatus('failed');
    }
  }

  return (
    <Dialog
      title={t('dialog.export')}
      onClose={close}
      className="is-wide"
      footer={(
        <>
          <button type="button" className="ep-btn-secondary" onClick={close}>{t('dialog.cancel')}</button>
          <button type="button" className="ep-btn-primary" disabled={status === 'working' || empty || tooLarge} onClick={() => { void runExport(); }}>
            {status === 'working' ? t('dialog.exporting') : `${t('dialog.export')} ${format}`}
          </button>
        </>
      )}
    >
      <div className="ep-export">
        <div className="ep-export-preview">
          {preview ? <SheetPreview sheet={preview} label={t('dialog.preview')} /> : <p className="ep-note">{t('dialog.nothingToExport')}</p>}
        </div>
        <div className="ep-export-options">
          <SwitchField label={t('dialog.format')} value={format} options={formats} text={(option) => option} onChange={setFormat} />
          <p className="ep-note">{t(picture ? 'dialog.pictureHint' : `dialog.formatHint.${format}`)}</p>
          {!isDXF && (
            <>
              <SelectField label={t('dialog.paperSize')} value={paperSize} options={PAPERS} text={(size) => (size === 'Letter' ? t('paper.letter') : size)} onChange={setPaperSize} />
              <SwitchField label={t('dialog.orientation')} value={orientation} options={ORIENTATIONS} text={(option) => t(`dialog.${option}`)} onChange={setOrientation} />
              {!picture && (
                <SelectField label={t('ui.scale')} value={scale} options={[FIT, ...scales]} text={(option) => (option === FIT ? t('dialog.fitPage') : option)} onChange={setScale} />
              )}
            </>
          )}
          {tooLarge && (
            <p className="ep-note is-warning" role="alert">
              {t('dialog.scaleOverflow')}{' '}
              {suggestion && <button type="button" className="ep-link" onClick={() => setScale(suggestion)}>{t('dialog.useScale')} {suggestion}</button>}
            </p>
          )}
          {!picture && <CheckField label={t('dialog.includeDimensions')} value={dimensions} onChange={setDimensions} />}
          {!picture && !isDXF && <CheckField label={t('dialog.compass')} value={compass} onChange={setCompass} />}
          {!picture && format === 'PNG' && <CheckField label={t('dialog.pngTransparent')} value={transparent} onChange={setTransparent} />}
          {!picture && format === 'PDF' && project.floors.length > 1 && <CheckField label={t('dialog.allFloors')} value={allFloors} onChange={setAllFloors} />}
          {!isDXF && !clear && <CheckField label={t('dialog.includeTitleBlock')} value={titleBlock} onChange={setTitleBlock} />}
          {options.titleBlock && (
            <>
              <TextField label={t('dialog.projectName')} value={name} onChange={setName} />
              <TextField label={t('dialog.author')} value={author} onChange={setAuthor} />
            </>
          )}
          {status === 'failed' && <p className="ep-error" role="alert">{t('dialog.exportFailed')}</p>}
        </div>
      </div>
    </Dialog>
  );
}

import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { NumberInput } from '@/components/shared/NumberInput';
import { UnitNumberInput } from '@/components/shared/UnitNumberInput';
import { isImperial } from '@/engine/snapping/grid';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import type { AreaBasis, FacadeDirection, PaperSize } from '@/types/project';
import { DISPLAY_UNITS } from '@/utils/units';
import type { DisplayUnit } from '@/utils/units';
import { useTranslation } from '@/utils/i18n';

const DIRECTIONS: FacadeDirection[] = ['north', 'east', 'south', 'west'];
const PAPERS: PaperSize[] = ['A4', 'A3', 'Letter'];
const SCALES = [10, 20, 25, 50, 75, 100, 150, 200, 250, 500];
const METRIC_GRID = [0.01, 0.05, 0.1, 0.25, 0.5, 1];
const IMPERIAL_GRID = [1, 3, 6, 12, 24].map((inches) => inches * 0.0254);

export function Select({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="ep-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="ep-input" value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
    </div>
  );
}

/** Everything that applies to the whole drawing. */
export function ProjectSettings() {
  const project = useProjectStore((s) => s.project);
  const store = useProjectStore.getState();
  const gridSize = useUIStore((s) => s.gridSize);
  const t = useTranslation();
  const [denominator] = project.scale.split(':').slice(1);
  const floor = project.floors[project.activeFloorIndex];
  const gridSizes = isImperial(project.displayUnit) ? IMPERIAL_GRID : METRIC_GRID;
  const inches = (meters: number) => `${Math.round(meters / 0.0254)}"`;
  const [name, setName] = useState(project.name);
  const [author, setAuthor] = useState(project.author ?? '');

  return (
    <>
      <h2>{t('ui.projectSettings')}</h2>
      <div className="ep-field">
        <label htmlFor="ep-project-name">{t('ui.projectName')}</label>
        <input
          id="ep-project-name"
          className="ep-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            const next = name.trim();
            if (!next) setName(project.name);
            else if (next !== project.name) store.setProjectMeta({ name: next });
          }}
        />
      </div>
      <div className="ep-field">
        <label htmlFor="ep-author">{t('ui.author')}</label>
        <input
          id="ep-author"
          className="ep-input"
          value={author}
          onChange={(event) => setAuthor(event.target.value)}
          onBlur={() => { if (author !== project.author) store.setProjectMeta({ author }); }}
        />
      </div>
      <Select label={t('ui.units')} value={project.displayUnit} onChange={(unit) => store.setDisplayUnit(unit as DisplayUnit)}>
        {DISPLAY_UNITS.map((unit) => <option key={unit} value={unit}>{t(`unit.${unit}`)}</option>)}
      </Select>
      <Select label={t('ui.gridSpacing')} value={String(gridSize)} onChange={(size) => useUIStore.getState().setGridSize(Number(size))}>
        <option value="0">{t('ui.gridAuto')}</option>
        {[...new Set([...gridSizes, ...(gridSize ? [gridSize] : [])])].map((size) => (
          <option key={size} value={size}>{isImperial(project.displayUnit) ? inches(size) : size < 1 ? `${Math.round(size * 1000) / 10} cm` : `${size} m`}</option>
        ))}
      </Select>
      <Select label={t('ui.areaBasis')} value={project.areaBasis ?? 'centerline'} onChange={(basis) => store.setAreaBasis(basis as AreaBasis)}>
        <option value="net">{t('area.net')}</option>
        <option value="centerline">{t('area.centerline')}</option>
      </Select>
      {floor && (
        <UnitNumberInput
          label={`${t('ui.floorHeight')} (${floor.name})`}
          value={floor.height}
          min={1.5}
          max={20}
          onChange={(height) => store.setFloorHeight(project.activeFloorIndex, height)}
        />
      )}
      <div className="ep-menu-separator" role="separator" />
      <Select label={t('ui.scale')} value={denominator} onChange={(value) => store.setScale(`1:${value}` as typeof project.scale)}>
        {[...new Set([...SCALES, Number(denominator)])].sort((a, b) => a - b).map((scale) => <option key={scale} value={scale}>1:{scale}</option>)}
      </Select>
      <NumberInput label={t('ui.customScale')} value={Number(denominator)} min={1} max={10000} step={1} onChange={(value) => store.setScale(`1:${Math.round(value)}` as typeof project.scale)} />
      <Select label={t('ui.paper')} value={project.paperSize} onChange={(size) => store.setPaperSize(size as PaperSize)}>
        {PAPERS.map((size) => <option key={size} value={size}>{size === 'Letter' ? t('paper.letter') : size}</option>)}
      </Select>
      <div className="ep-menu-separator" role="separator" />
      <NumberInput label={t('ui.northAngle')} value={project.northAngle ?? 0} unit="°" step={15} onChange={(angle) => store.setNorthAngle(angle)} />
      <Select label={t('ui.frontDirection')} value={project.frontDirection ?? 'north'} onChange={(direction) => store.setFrontDirection(direction as FacadeDirection)}>
        {DIRECTIONS.map((direction) => <option key={direction} value={direction}>{t(`dir.${direction}`)}</option>)}
      </Select>
    </>
  );
}

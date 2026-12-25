import type { ReactNode } from 'react';
import { canArrange, toggleLockSelection } from '@/commands/edit';
import { runCommand } from '@/commands/registry';
import { CommandButton } from '@/components/shared/CommandItems';
import { Icon } from '@/components/shared/icons';
import type { IconName } from '@/components/shared/icons';
import { IconButton } from '@/components/shared/IconButton';
import { UnitNumberInput } from '@/components/shared/UnitNumberInput';
import { getStampById } from '@/library';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import type { ArchLineStyle, DoorStyle, ShapeKind, StairStyle, WindowStyle } from '@/types/elements';
import { useTranslation } from '@/utils/i18n';

const DOORS: DoorStyle[] = ['single', 'double', 'sliding', 'pocket', 'folding', 'revolving'];
const WINDOWS: WindowStyle[] = ['single', 'double', 'sliding', 'fixed', 'casement', 'awning'];
const STAIRS: StairStyle[] = ['straight', 'l-shaped', 'u-shaped', 'spiral', 'winder', 'curved'];
const SHAPES: ShapeKind[] = ['rectangle', 'circle', 'triangle'];
const LINES: ArchLineStyle[] = ['colindancia', 'limite-lote', 'eje', 'setback', 'center'];

/** Settings of the active tool, or actions for the selection, right above the plan. */
export function OptionsBar() {
  const tool = useUIStore((s) => s.activeTool);
  const selecting = useUIStore((s) => s.activeTool === 'select' && s.selectedIds.length > 0);
  const t = useTranslation();
  return (
    <div className="ep-options" role="group" aria-label={t('ui.toolOptions')}>
      <span className="ep-options-title">
        <Icon name={tool} size={16} />
        {t(`tool.${tool}`)}
      </span>
      {selecting ? <SelectionActions /> : <ToolOptions />}
    </div>
  );
}

function ToolOptions() {
  const ui = useUIStore();
  const t = useTranslation();
  const stamp = ui.activeStampId ? getStampById(ui.activeStampId) : undefined;
  let options: ReactNode = null;
  switch (ui.activeTool) {
    case 'wall':
      options = (
        <>
          <Choice
            label={t('option.wallMode')}
            values={['line', 'rect'] as const}
            value={ui.wallMode}
            text={(mode) => t(`option.wall.${mode}`)}
            onChange={ui.setWallMode}
          />
          <UnitNumberInput inline label={t('field.thickness')} value={ui.wallDefaults.thickness} min={0.03} max={1.5} onChange={(thickness) => ui.setWallDefaults({ thickness })} />
          <UnitNumberInput inline label={t('field.height')} value={ui.wallDefaults.height} min={0.1} max={20} onChange={(height) => ui.setWallDefaults({ height })} />
        </>
      );
      break;
    case 'door':
      options = <Choice label={t('field.style')} values={DOORS} value={ui.activeDoorStyle} text={(style) => t(`doorStyle.${style}`)} onChange={ui.setDoorStyle} />;
      break;
    case 'window':
      options = <Choice label={t('field.style')} values={WINDOWS} value={ui.activeWindowStyle} text={(style) => t(`windowStyle.${style}`)} onChange={ui.setWindowStyle} />;
      break;
    case 'stair':
      options = <Choice label={t('field.style')} values={STAIRS} value={ui.activeStairStyle} text={(style) => t(`stairStyle.${style}`)} onChange={ui.setStairStyle} />;
      break;
    case 'shape':
      options = <Choice label={t('field.style')} values={SHAPES} value={ui.activeShapeKind} text={(kind) => t(`shapeKind.${kind}`)} onChange={ui.setShapeKind} />;
      break;
    case 'archline':
      options = <Choice label={t('field.style')} values={LINES} value={ui.activeArchLineStyle} text={(style) => t(`archStyle.${style}`)} onChange={ui.setArchLineStyle} />;
      break;
    case 'room':
      options = <button type="button" className="ep-btn-secondary" onClick={() => runCommand('plan.rooms')}>{t('command.detectRooms')}</button>;
      break;
    case 'dimension':
      options = <button type="button" className="ep-btn-secondary" onClick={() => runCommand('plan.dimensions')}>{t('command.autoDimension')}</button>;
      break;
    case 'stamp':
      options = (
        <button type="button" className="ep-btn-secondary" onClick={() => ui.showPanel('library')}>
          {stamp ? (ui.language === 'es' ? stamp.nameEs : stamp.name) : t('option.chooseSymbol')}
        </button>
      );
      break;
  }
  return (
    <>
      {options}
      <span className="ep-options-hint">{t(ui.activeTool === 'wall' && ui.wallMode === 'rect' ? 'hint.wallRect' : `hint.${ui.activeTool}`)}</span>
    </>
  );
}

function Choice<T extends string>({ label, values, value, text, onChange }: {
  label: string; values: readonly T[]; value: T; text: (value: T) => string; onChange: (value: T) => void;
}) {
  return (
    <div className="ep-segmented" role="group" aria-label={label}>
      {values.map((option) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>{text(option)}</button>
      ))}
    </div>
  );
}

function SelectionActions() {
  const count = useUIStore((s) => s.selectedIds.length);
  const locked = useProjectStore(({ project }) => {
    const elements = project.floors[project.activeFloorIndex]?.elements ?? {};
    return useUIStore.getState().selectedIds.every((id) => elements[id]?.locked);
  });
  const t = useTranslation();
  const lock: { icon: IconName; label: string } = locked
    ? { icon: 'unlock', label: t('command.unlock') }
    : { icon: 'lock', label: t('command.lock') };
  return (
    <>
      <span className="ep-options-count">{count === 1 ? t('ui.oneSelected') : `${count} ${t('ui.manySelected')}`}</span>
      <div className="ep-options-group">
        <CommandButton id="arrange.rotate" />
        <CommandButton id="arrange.mirrorX" />
        <CommandButton id="arrange.mirrorY" />
      </div>
      {canArrange(2) && (
        <div className="ep-options-group">
          {['alignLeft', 'alignCenter', 'alignRight', 'alignTop', 'alignMiddle', 'alignBottom'].map((id) => <CommandButton key={id} id={`arrange.${id}`} />)}
          <CommandButton id="arrange.distributeX" />
          <CommandButton id="arrange.distributeY" />
        </div>
      )}
      <div className="ep-options-group">
        <CommandButton id="arrange.front" />
        <CommandButton id="arrange.back" />
        <IconButton icon={lock.icon} label={lock.label} onClick={toggleLockSelection} size={17} />
        <CommandButton id="arrange.hide" />
      </div>
      <div className="ep-options-group">
        <CommandButton id="edit.duplicate" />
        <CommandButton id="edit.delete" />
      </div>
    </>
  );
}

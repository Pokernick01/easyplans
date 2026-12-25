import { useState } from 'react';
import { runCommand, shortcutOf } from '@/commands/registry';
import { Dropdown } from '@/components/shared/FloatingPanel';
import { Icon } from '@/components/shared/icons';
import type { IconName } from '@/components/shared/icons';
import { IconButton } from '@/components/shared/IconButton';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';
import { formatInUnit } from '@/utils/units';

export function BottomBar() {
  const modelView = useUIStore((s) => s.viewMode === 'isometric');
  const isMobile = useUIStore((s) => s.isMobile);
  return (
    <footer className="ep-status">
      <FloorTabs />
      {!modelView && (
        <>
          {!isMobile && <Coordinates />}
          {!isMobile && <DraftingToggles />}
          <ZoomControls />
        </>
      )}
    </footer>
  );
}

function Coordinates() {
  const { x, y } = useUIStore((s) => s.cursorWorldPos);
  const unit = useProjectStore((s) => s.project.displayUnit);
  return (
    <span className="ep-coordinates">
      <span>X</span> <output>{formatInUnit(x, unit)}</output>
      <span>Y</span> <output>{formatInUnit(y, unit)}</output>
    </span>
  );
}

function DraftingToggles() {
  const grid = useUIStore((s) => s.showGrid);
  const snap = useUIStore((s) => s.snapEnabled);
  const ortho = useUIStore((s) => s.orthoEnabled);
  const dimensions = useUIStore((s) => s.showDimensions);
  const rulers = useUIStore((s) => s.showRulers);
  const below = useUIStore((s) => s.showFloorBelow);
  const upstairs = useProjectStore((s) => s.project.activeFloorIndex > 0);
  const t = useTranslation();
  const toggles: Array<{ id: string; icon: IconName; label: string; active: boolean }> = [
    { id: 'view.grid', icon: 'grid', label: 'ui.grid', active: grid },
    { id: 'view.snap', icon: 'snap', label: 'ui.snap', active: snap },
    { id: 'view.ortho', icon: 'ortho', label: 'ui.ortho', active: ortho },
    { id: 'view.dimensions', icon: 'dimension', label: 'ui.dimensions', active: dimensions },
    { id: 'view.rulers', icon: 'ruler', label: 'ui.rulers', active: rulers },
    ...(upstairs ? [{ id: 'view.floorBelow', icon: 'layers' as const, label: 'ui.floorBelow', active: below }] : []),
  ];
  return (
    <div className="ep-status-group" role="group" aria-label={t('ui.draftingAids')}>
      {toggles.map(({ id, icon, label, active }) => (
        <IconButton key={id} icon={icon} label={t(label)} shortcut={shortcutOf(id)} active={active} onClick={() => runCommand(id)} tip="top" size={16} />
      ))}
    </div>
  );
}

function ZoomControls() {
  const zoom = useUIStore((s) => s.zoom);
  const t = useTranslation();
  return (
    <div className="ep-status-group" role="group" aria-label={t('ui.zoom')}>
      <IconButton icon="fit" label={t('ui.zoomToFit')} shortcut={shortcutOf('view.fit')} onClick={() => runCommand('view.fit')} tip="top" size={16} />
      <IconButton icon="minus" label={t('command.zoomOut')} shortcut={shortcutOf('view.zoomOut')} onClick={() => runCommand('view.zoomOut')} tip="top" size={16} />
      <button type="button" className="ep-zoom-value" aria-label={t('command.zoomActual')} data-tip={`${t('command.zoomActual')}  ${shortcutOf('view.actual')}`} data-tip-side="top" onClick={() => runCommand('view.actual')}>
        {Math.round(zoom * 100)}%
      </button>
      <IconButton icon="plus" label={t('command.zoomIn')} shortcut={shortcutOf('view.zoomIn')} onClick={() => runCommand('view.zoomIn')} tip="top" size={16} />
    </div>
  );
}

function FloorTabs() {
  const floors = useProjectStore((s) => s.project.floors);
  const active = useProjectStore((s) => s.project.activeFloorIndex);
  const [renaming, setRenaming] = useState<string | null>(null);
  const t = useTranslation();
  const store = useProjectStore.getState();

  async function removeFloor(index: number) {
    const floor = floors[index];
    if (Object.keys(floor.elements).length) {
      const answer = await useUIStore.getState().confirm({
        title: t('ui.removeFloor'),
        message: `${t('confirm.removeFloor')} "${floor.name}"`,
        confirmLabel: t('ui.removeFloor'),
        danger: true,
      });
      if (answer !== 'confirm') return;
    }
    store.removeFloor(index);
  }

  return (
    <div className="ep-floors" role="group" aria-label={t('ui.floors')}>
      {floors.map((floor, index) => (
        <div key={floor.id} className={`ep-floor-tab${index === active ? ' is-active' : ''}`}>
          {renaming === floor.id ? (
            <input
              className="ep-input"
              aria-label={t('ui.renameFloor')}
              autoFocus
              defaultValue={floor.name}
              size={Math.max(8, floor.name.length)}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={(event) => {
                const name = event.target.value.trim();
                if (name && name !== floor.name) store.renameFloor(index, name);
                setRenaming(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
                else if (event.key === 'Escape') {
                  event.stopPropagation();
                  event.currentTarget.value = floor.name;
                  setRenaming(null);
                }
              }}
            />
          ) : (
            <button type="button" aria-pressed={index === active} onClick={() => store.setActiveFloor(index)} onDoubleClick={() => setRenaming(floor.id)}>
              {floor.name}
            </button>
          )}
          {index === active && renaming !== floor.id && (
            <Dropdown label={t('ui.floorActions')} className="ep-floor-more" button={<Icon name="chevronDown" size={12} />}>
              {(close) => (
                <>
                  <MenuItem icon="pencil" label={t('ui.renameFloor')} onClick={() => { close(); setRenaming(floor.id); }} />
                  <MenuItem icon="duplicate" label={t('ui.duplicateFloor')} onClick={() => { close(); store.duplicateFloor(index); }} />
                  {floors.length > 1 && <MenuItem icon="trash" label={t('ui.removeFloor')} onClick={() => { close(); void removeFloor(index); }} />}
                </>
              )}
            </Dropdown>
          )}
        </div>
      ))}
      <IconButton icon="plus" label={t('ui.addFloor')} onClick={() => runCommand('plan.addFloor')} tip="top" size={15} />
    </div>
  );
}

function MenuItem({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className="ep-dropdown-item ep-menu-item" onClick={onClick}>
      <Icon name={icon} size={16} /><span>{label}</span>
    </button>
  );
}

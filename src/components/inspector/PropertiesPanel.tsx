import { useMemo } from 'react';
import { toggleLockSelection } from '@/commands/edit';
import { runCommand } from '@/commands/registry';
import { Icon } from '@/components/shared/icons';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import type { AnyElement, ElementType } from '@/types/elements';
import { useTranslation } from '@/utils/i18n';
import { ElementPanel } from './element-panels';
import { FloorPanel } from './FloorPanel';
import { ELEMENT_ICONS, elementName } from './names';

export function PropertiesPanel() {
  const selectedIds = useUIStore((s) => s.selectedIds);
  const language = useUIStore((s) => s.language);
  const unit = useProjectStore((s) => s.project.displayUnit);
  const elements = useProjectStore(({ project }) => project.floors[project.activeFloorIndex]?.elements);
  const t = useTranslation();
  const items = useMemo(() => selectedIds.flatMap((id) => elements?.[id] ?? []), [selectedIds, elements]);
  if (!items.length) return <FloorPanel />;

  const byType = new Map<ElementType, AnyElement[]>();
  for (const el of items) byType.set(el.type, [...(byType.get(el.type) ?? []), el]);
  const [type] = byType.keys();
  const sameType = byType.size === 1;
  const locked = items.every((el) => el.locked);
  const title = items.length === 1
    ? (type === 'furniture' || type === 'room' ? elementName(items[0], t, language, unit) : t(`prop.${type}`))
    : sameType ? `${items.length} × ${t(`prop.${type}`)}` : `${items.length} ${t('ui.selectedObjects')}`;

  return (
    <div className="ep-panel-scroll" key={selectedIds.join()}>
      <header className="ep-panel-title">
        <Icon name={sameType ? ELEMENT_ICONS[type] : 'layers'} size={18} />
        <h2>{title}</h2>
      </header>
      {locked && (
        <p className="ep-note">
          {t('ui.lockedNotice')} <button type="button" className="ep-link" onClick={toggleLockSelection}>{t('command.unlock')}</button>
        </p>
      )}
      {sameType ? (
        <fieldset disabled={locked} className="ep-panel-fields">
          <ElementPanel items={items} />
        </fieldset>
      ) : (
        <ul className="ep-kind-list">
          {[...byType].map(([kind, list]) => (
            <li key={kind}>
              <button type="button" onClick={() => useUIStore.getState().select(list.map((el) => el.id))}>
                <Icon name={ELEMENT_ICONS[kind]} size={16} />
                <span>{t(`layer.${kind}`)}</span>
                <span className="ep-count">{list.length}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <div className="ep-panel-footer">
          <button type="button" className="ep-btn-danger" onClick={() => runCommand('edit.delete')}>
            {t('ui.delete')}{items.length > 1 ? ` (${items.length})` : ''}
          </button>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { zoomToSelection } from '@/commands/plan';
import { Icon } from '@/components/shared/icons';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import type { AnyElement, ElementType } from '@/types/elements';
import { useTranslation } from '@/utils/i18n';
import { ELEMENT_ICONS, elementName } from './names';

const ORDER: ElementType[] = ['wall', 'door', 'window', 'room', 'stair', 'furniture', 'shape', 'dimension', 'text', 'archline'];

function patch(list: AnyElement[], change: Partial<Pick<AnyElement, 'visible' | 'locked'>>): void {
  const { project, updateElements } = useProjectStore.getState();
  updateElements(project.activeFloorIndex, Object.fromEntries(list.map((el) => [el.id, change])));
}

/** Show, hide and lock what is on the floor, by kind or one by one. */
export function LayersPanel() {
  const elements = useProjectStore(({ project }) => project.floors[project.activeFloorIndex]?.elements);
  const unit = useProjectStore((s) => s.project.displayUnit);
  const selectedIds = useUIStore((s) => s.selectedIds);
  const language = useUIStore((s) => s.language);
  const t = useTranslation();
  const [open, setOpen] = useState<ReadonlySet<ElementType>>(new Set());
  const groups = useMemo(() => {
    const all = Object.values(elements ?? {});
    return ORDER.map((type) => ({ type, list: all.filter((el) => el.type === type) })).filter(({ list }) => list.length);
  }, [elements]);
  const selected = new Set(selectedIds);

  if (!groups.length) return <p className="ep-panel-empty">{t('layers.empty')}</p>;

  const toggles = (list: AnyElement[], name: string) => {
    const visible = list.some((el) => el.visible);
    const locked = list.every((el) => el.locked);
    return (
      <>
        <button
          type="button"
          className="ep-layer-toggle"
          aria-pressed={locked}
          aria-label={`${t(locked ? 'command.unlock' : 'command.lock')}: ${name}`}
          onClick={() => patch(list, { locked: !locked })}
        ><Icon name={locked ? 'lock' : 'unlock'} size={15} /></button>
        <button
          type="button"
          className="ep-layer-toggle"
          aria-pressed={!visible}
          aria-label={`${t(visible ? 'command.hide' : 'command.show')}: ${name}`}
          onClick={() => {
            patch(list, { visible: !visible });
            if (visible) {
              const hidden = new Set(list.map((el) => el.id));
              useUIStore.getState().select(selectedIds.filter((id) => !hidden.has(id)));
            }
          }}
        ><Icon name={visible ? 'eye' : 'eyeOff'} size={15} /></button>
      </>
    );
  };

  return (
    <ul className="ep-layers">
      {groups.map(({ type, list }) => {
        const expanded = open.has(type);
        const name = t(`layer.${type}`);
        return (
          <li key={type}>
            <div className="ep-layer">
              <button
                type="button"
                className="ep-layer-name"
                aria-expanded={expanded}
                onClick={() => setOpen((current) => {
                  const next = new Set(current);
                  if (!next.delete(type)) next.add(type);
                  return next;
                })}
              >
                <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={12} />
                <Icon name={ELEMENT_ICONS[type]} size={16} />
                <span>{name}</span>
                <span className="ep-count">{list.length}</span>
              </button>
              {toggles(list, name)}
            </div>
            {expanded && (
              <ul>
                {list.map((el) => {
                  const label = elementName(el, t, language, unit);
                  return (
                    <li key={el.id} className={`ep-layer is-item${selected.has(el.id) ? ' is-selected' : ''}${el.visible ? '' : ' is-hidden'}`}>
                      <button
                        type="button"
                        className="ep-layer-name"
                        aria-pressed={selected.has(el.id)}
                        onClick={(event) => {
                          const ui = useUIStore.getState();
                          ui.setTool('select');
                          if (event.shiftKey || event.ctrlKey || event.metaKey) {
                            ui.select(selected.has(el.id) ? selectedIds.filter((id) => id !== el.id) : [...selectedIds, el.id]);
                          } else ui.select([el.id]);
                        }}
                        onDoubleClick={() => { if (useUIStore.getState().viewMode === 'plan') zoomToSelection(); }}
                      ><span>{label}</span></button>
                      {toggles([el], label)}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

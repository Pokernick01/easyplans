import { useMemo, useRef, useState } from 'react';
import { paste } from '@/commands/edit';
import { commands, runCommand, showKeys } from '@/commands/registry';
import type { CommandGroup } from '@/commands/registry';
import { CommandItems } from '@/components/shared/CommandItems';
import { Dialog } from '@/components/shared/Dialog';
import { FloatingPanel } from '@/components/shared/FloatingPanel';
import { Icon } from '@/components/shared/icons';
import type { IconName } from '@/components/shared/icons';
import { allStamps } from '@/library';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';

/** Short messages in the corner of the plan. */
export function Toasts() {
  const toasts = useUIStore((s) => s.toasts);
  const { dismissToast } = useUIStore.getState();
  const t = useTranslation();
  const icons: Record<string, IconName> = { success: 'check', error: 'warning', info: 'message' };
  return (
    <div className="ep-toasts" role="status">
      {toasts.map(({ id, message, kind, action }) => (
        <div key={id} className={`ep-toast is-${kind}`}>
          <Icon name={icons[kind]} size={16} />
          <span>{message}</span>
          {action && <button type="button" className="ep-link" onClick={() => { dismissToast(id); action.run(); }}>{action.label}</button>}
          <button type="button" className="ep-close-btn" onClick={() => dismissToast(id)} aria-label={t('support.close')}><Icon name="close" size={13} /></button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const request = useUIStore((s) => s.confirmRequest);
  const { resolveConfirm } = useUIStore.getState();
  const t = useTranslation();
  if (!request) return null;
  return (
    <Dialog
      role="alertdialog"
      title={request.title}
      onClose={() => resolveConfirm('cancel')}
      className="is-small"
      footer={(
        <>
          <button type="button" className="ep-btn-secondary" onClick={() => resolveConfirm('cancel')}>{t('dialog.cancel')}</button>
          <button type="button" className={request.danger ? 'ep-btn-danger' : 'ep-btn-primary'} onClick={() => resolveConfirm('confirm')}>{request.confirmLabel}</button>
          {request.otherLabel && <button type="button" className="ep-btn-primary" onClick={() => resolveConfirm('other')}>{request.otherLabel}</button>}
        </>
      )}
    >
      <p>{request.message}</p>
    </Dialog>
  );
}

const GROUPS: CommandGroup[] = ['tools', 'edit', 'arrange', 'plan', 'view', 'file'];

export function ShortcutsSheet() {
  const t = useTranslation();
  const mouse = ['pan', 'zoom', 'add', 'cycle', 'free', 'axis', 'copyDrag', 'typeLength', 'nudge'];
  return (
    <Dialog title={t('ui.shortcuts')} onClose={() => useUIStore.getState().setShortcutsOpen(false)} className="is-wide">
      <div className="ep-shortcuts">
        <section>
          <h3>{t('shortcuts.gestures')}</h3>
          <dl>{mouse.map((id) => <div key={id}><dt>{t(`gesture.${id}`)}</dt><dd><kbd>{t(`gesture.${id}.keys`)}</kbd></dd></div>)}</dl>
        </section>
        {GROUPS.map((group) => {
          const list = commands.filter((command) => command.group === group && command.keys?.length);
          return list.length > 0 && (
            <section key={group}>
              <h3>{t(`menu.${group}`)}</h3>
              <dl>
                {list.map((command) => (
                  <div key={command.id}>
                    <dt>{t(command.label)}</dt>
                    <dd>{command.keys!.map((keys) => <kbd key={keys}>{showKeys(keys)}</kbd>)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}

interface Match { id: string; label: string; hint: string; icon: IconName; disabled?: boolean; run: () => void }

const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** Find any command or library symbol by name. */
export function CommandPalette() {
  const t = useTranslation();
  const language = useUIStore((s) => s.language);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const close = () => useUIStore.getState().setCommandPaletteOpen(false);

  const matches = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const fits = (text: string) => words.every((word) => fold(text).includes(word));
    const found: Match[] = commands
      .filter((command) => fits(`${t(command.label)} ${t(`menu.${command.group}`)}`))
      .map((command) => ({
        id: command.id,
        label: t(command.label),
        hint: command.keys?.[0] ? showKeys(command.keys[0]) : t(`menu.${command.group}`),
        icon: command.icon ?? 'more',
        disabled: command.enabled?.() === false,
        run: () => runCommand(command.id),
      }));
    if (words.length) {
      found.push(...allStamps.filter((stamp) => fits(`${stamp.name} ${stamp.nameEs}`)).slice(0, 12).map((stamp) => ({
        id: `stamp.${stamp.id}`,
        label: language === 'es' ? stamp.nameEs : stamp.name,
        hint: t('tab.library'),
        icon: 'stamp' as const,
        run: () => {
          const ui = useUIStore.getState();
          ui.setActiveStamp(stamp.id);
          ui.setTool('stamp');
        },
      })));
    }
    // Commands that cannot run right now go last instead of disappearing.
    return found.sort((a, b) => Number(a.disabled ?? false) - Number(b.disabled ?? false));
  }, [query, language, t]);

  const active = Math.min(current, matches.length - 1);
  const choose = (match: Match | undefined) => {
    if (!match || match.disabled) return;
    close();
    match.run();
  };
  const move = (to: number) => {
    const next = (to + matches.length) % Math.max(1, matches.length);
    setCurrent(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <Dialog title={t('ui.searchCommands')} onClose={close} className="is-palette">
      <div className="ep-palette-search">
        <Icon name="search" size={18} />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={matches[active] ? `palette-${active}` : undefined}
          aria-label={t('ui.searchCommands')}
          placeholder={t('palette.placeholder')}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setCurrent(0); }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') move(active + 1);
            else if (event.key === 'ArrowUp') move(active - 1);
            else if (event.key === 'Enter') choose(matches[active]);
            else if (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)) close();
            else return;
            event.preventDefault();
          }}
        />
      </div>
      <ul ref={list} id="palette-list" role="listbox" aria-label={t('ui.searchCommands')}>
        {matches.map((match, i) => (
          <li
            key={match.id}
            id={`palette-${i}`}
            role="option"
            aria-selected={i === active}
            aria-disabled={match.disabled}
            onPointerMove={() => { if (i !== active) setCurrent(i); }}
            onClick={() => choose(match)}
          >
            <Icon name={match.icon} size={17} /><span>{match.label}</span><small>{match.hint}</small>
          </li>
        ))}
      </ul>
      {!matches.length && <p className="ep-note">{t('palette.none')}</p>}
    </Dialog>
  );
}

const ON_SELECTION = [
  'edit.cut', 'edit.copy', 'edit.duplicate', 'edit.delete', null,
  'arrange.rotate', 'arrange.mirrorX', 'arrange.mirrorY', null,
  'arrange.front', 'arrange.back', 'arrange.lock', 'arrange.hide', null, 'edit.selectSimilar', 'view.fitSelection',
];
const ON_PLAN = ['edit.selectAll', null, 'plan.rooms', 'plan.dimensions', null, 'arrange.showAll', 'arrange.unlockAll', 'view.fit'];

export function ContextMenu() {
  const menu = useUIStore((s) => s.contextMenu);
  const hasSelection = useUIStore((s) => s.selectedIds.length > 0);
  const canPaste = useUIStore((s) => s.clipboard !== null);
  const t = useTranslation();
  if (!menu) return null;
  const close = () => useUIStore.getState().setContextMenu(null);
  return (
    <FloatingPanel anchor={menu} label={t('ui.contextMenu')} onClose={close}>
      {canPaste && (
        <>
          <button type="button" role="menuitem" className="ep-dropdown-item ep-menu-item" onClick={() => { close(); paste(menu.world); }}>
            <Icon name="paste" size={16} /><span>{t('command.pasteHere')}</span>
          </button>
          <div className="ep-menu-separator" role="separator" />
        </>
      )}
      <CommandItems ids={hasSelection ? ON_SELECTION : ON_PLAN} onRun={close} />
    </FloatingPanel>
  );
}

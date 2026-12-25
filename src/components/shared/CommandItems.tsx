import { getCommand, runCommand, shortcutOf } from '@/commands/registry';
import { useTranslation } from '@/utils/i18n';
import { Icon } from './icons';
import { IconButton } from './IconButton';

/** Menu rows for commands; `null` draws a separator. */
export function CommandItems({ ids, onRun }: { ids: Array<string | null>; onRun: () => void }) {
  const t = useTranslation();
  return ids.map((id, i) => {
    if (id === null) return <div key={`separator-${i}`} className="ep-menu-separator" role="separator" />;
    const command = getCommand(id);
    const checked = command.checked?.();
    return (
      <button
        key={id}
        type="button"
        role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={checked}
        className="ep-dropdown-item ep-menu-item"
        disabled={command.enabled?.() === false}
        onClick={() => {
          onRun();
          runCommand(id);
        }}
      >
        {command.icon ? <Icon name={command.icon} size={16} /> : <span style={{ width: 16 }} />}
        <span>{t(command.label)}</span>
        {checked && <Icon name="check" size={14} />}
        <kbd>{shortcutOf(id)}</kbd>
      </button>
    );
  });
}

/** Icon button for a command. The caller subscribes to whatever makes it enabled. */
export function CommandButton({ id, active, tip }: { id: string; active?: boolean; tip?: 'top' | 'bottom' }) {
  const t = useTranslation();
  const command = getCommand(id);
  return (
    <IconButton
      icon={command.icon ?? 'more'}
      label={t(command.label)}
      shortcut={shortcutOf(id)}
      active={active}
      disabled={command.enabled?.() === false}
      onClick={() => runCommand(id)}
      tip={tip}
      size={17}
    />
  );
}

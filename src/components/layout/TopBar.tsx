import { useState } from 'react';
import { useStore } from 'zustand';
import { runCommand, shortcutOf } from '@/commands/registry';
import { CommandButton, CommandItems } from '@/components/shared/CommandItems';
import { Dropdown } from '@/components/shared/FloatingPanel';
import { Icon } from '@/components/shared/icons';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import type { ViewMode } from '@/types/project';
import { useTranslation } from '@/utils/i18n';
import { ProjectSettings } from './ProjectSettings';

const MENUS: Array<{ label: string; ids: Array<string | null> }> = [
  { label: 'menu.file', ids: ['file.new', 'file.open', null, 'file.save', 'file.saveAs', 'file.export', null, 'file.clear'] },
  {
    label: 'menu.edit',
    ids: ['edit.undo', 'edit.redo', null, 'edit.cut', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.delete', null, 'edit.selectAll', 'edit.selectSimilar'],
  },
  {
    label: 'menu.arrange',
    ids: [
      'arrange.rotate', 'arrange.mirrorX', 'arrange.mirrorY', null, 'arrange.front', 'arrange.back', null,
      'arrange.lock', 'arrange.unlockAll', 'arrange.hide', 'arrange.showAll',
    ],
  },
  { label: 'menu.plan', ids: ['plan.rooms', 'plan.dimensions', null, 'plan.addFloor', 'plan.copyWallsBelow'] },
  {
    label: 'menu.view',
    ids: [
      'view.3d', null, 'view.zoomIn', 'view.zoomOut', 'view.actual', 'view.fit', 'view.fitSelection', null,
      'view.grid', 'view.rulers', 'view.dimensions', 'view.floorBelow', null, 'view.shortcuts',
    ],
  },
];

const VIEWS: Array<{ mode: ViewMode; label: string; icon: 'plan' | 'cube' }> = [
  { mode: 'plan', label: 'view.plan', icon: 'plan' },
  { mode: 'isometric', label: 'view.isometric', icon: 'cube' },
];

export function TopBar() {
  const viewMode = useUIStore((s) => s.viewMode);
  const isMobile = useUIStore((s) => s.isMobile);
  const t = useTranslation();
  // Undo and redo are enabled by history, which lives beside the project.
  useStore(useProjectStore.temporal, (s) => `${s.pastStates.length > 0}${s.futureStates.length > 0}`);

  return (
    <header className="ep-topbar">
      <span className="ep-logo">Easy<span>Plans</span></span>
      {isMobile ? (
        <Dropdown label={t('ui.menu')} className="ep-tool-btn" button={<Icon name="menu" />}>
          {(close) => <CommandItems ids={MENUS.flatMap(({ ids }, i) => (i ? [null, ...ids] : ids))} onRun={close} />}
        </Dropdown>
      ) : (
        <nav className="ep-menubar" aria-label={t('ui.menu')}>
          {MENUS.map(({ label, ids }) => (
            <Dropdown key={label} label={t(label)} button={t(label)}>
              {(close) => <CommandItems ids={ids} onRun={close} />}
            </Dropdown>
          ))}
        </nav>
      )}

      <ProjectTitle />

      <div className="ep-view-tabs" role="group" aria-label={t('menu.view')}>
        {VIEWS.map(({ mode, label, icon }) => (
          <button
            key={mode}
            type="button"
            className={`ep-view-tab ${viewMode === mode ? 'active' : ''}`}
            aria-pressed={viewMode === mode}
            onClick={() => useUIStore.getState().setViewMode(mode)}
          >
            <Icon name={icon} size={15} />
            {t(label)}
          </button>
        ))}
      </div>

      <div className="ep-topbar-actions">
        <CommandButton id="edit.undo" />
        <CommandButton id="edit.redo" />
        <Dropdown
          label={t('ui.projectSettings')}
          role="dialog"
          align="end"
          className="ep-tool-btn"
          panelClass="ep-settings"
          tip="bottom"
          button={<Icon name="sliders" />}
        >
          {() => <ProjectSettings />}
        </Dropdown>
        <button type="button" className="ep-btn-primary ep-export-btn" onClick={() => runCommand('file.export')} aria-label={t('ui.export')}>
          <Icon name="export" size={16} />
          <span>{t('ui.export')}</span>
        </button>
        <HelpMenu />
      </div>
    </header>
  );
}

function ProjectTitle() {
  const name = useProjectStore((s) => s.project.name);
  const status = useUIStore((s) => s.saveStatus);
  const t = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const next = draft?.trim();
    if (next && next !== name) useProjectStore.getState().setProjectMeta({ name: next });
    setDraft(null);
  };
  return (
    <div className="ep-project">
      <input
        className="ep-project-name"
        aria-label={t('ui.projectName')}
        value={draft ?? name}
        size={Math.max(8, Math.min(28, (draft ?? name).length + 1))}
        spellCheck={false}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          else if (event.key === 'Escape') {
            event.stopPropagation();
            setDraft(null);
          }
        }}
      />
      <span className={`ep-save-status is-${status}`} role="status">{t(`save.${status}`)}</span>
    </div>
  );
}

function HelpMenu() {
  const language = useUIStore((s) => s.language);
  const t = useTranslation();
  const ui = useUIStore.getState();
  return (
    <Dropdown label={t('ui.help')} align="end" className="ep-tool-btn" tip="bottom" button={<Icon name="help" />}>
      {(close) => (
        <>
          <button type="button" role="menuitem" className="ep-dropdown-item ep-menu-item" onClick={() => { close(); ui.setCommandPaletteOpen(true); }}>
            <Icon name="search" size={16} /><span>{t('ui.searchCommands')}</span><kbd>Ctrl+K</kbd>
          </button>
          <button type="button" role="menuitem" className="ep-dropdown-item ep-menu-item" onClick={() => { close(); ui.setShortcutsOpen(true); }}>
            <Icon name="keyboard" size={16} /><span>{t('ui.shortcuts')}</span><kbd>{shortcutOf('view.shortcuts')}</kbd>
          </button>
          <a role="menuitem" className="ep-dropdown-item ep-menu-item" href={`/manual.html?lang=${language}`} target="_blank" rel="noopener noreferrer" onClick={close}>
            <Icon name="help" size={16} /><span>{t('tooltip.help')}</span>
          </a>
          <div className="ep-menu-separator" role="separator" />
          <button type="button" role="menuitem" className="ep-dropdown-item ep-menu-item" onClick={() => { close(); ui.setSuggestionDialogOpen(true); }}>
            <Icon name="message" size={16} /><span>{t('support.suggestions')}</span>
          </button>
          <button type="button" role="menuitem" className="ep-dropdown-item ep-menu-item is-support" onClick={() => { close(); ui.setSupportDialogOpen(true); }}>
            <Icon name="heart" size={16} /><span>{t('support.apoyame')}</span>
          </button>
          <div className="ep-menu-separator" role="separator" />
          {(['es', 'en'] as const).map((code) => (
            <button
              key={code}
              type="button"
              role="menuitemradio"
              aria-checked={language === code}
              className="ep-dropdown-item ep-menu-item"
              onClick={() => { close(); ui.setLanguage(code); }}
            >
              {language === code ? <Icon name="check" size={16} /> : <span style={{ width: 16 }} />}
              <span lang={code}>{code === 'es' ? 'Español' : 'English'}</span>
            </button>
          ))}
        </>
      )}
    </Dropdown>
  );
}

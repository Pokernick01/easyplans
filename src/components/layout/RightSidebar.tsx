import { LayersPanel } from '@/components/inspector/LayersPanel';
import { LibraryPanel } from '@/components/inspector/LibraryPanel';
import { PropertiesPanel } from '@/components/inspector/PropertiesPanel';
import { Icon } from '@/components/shared/icons';
import type { IconName } from '@/components/shared/icons';
import { useUIStore } from '@/store/ui-store';
import type { SidebarTab } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';

const TABS: Array<{ id: SidebarTab; icon: IconName }> = [
  { id: 'properties', icon: 'sliders' },
  { id: 'library', icon: 'library' },
  { id: 'layers', icon: 'layers' },
];

export function RightSidebar() {
  const tab = useUIStore((s) => s.rightSidebarTab);
  const open = useUIStore((s) => s.rightSidebarOpen);
  const modelView = useUIStore((s) => s.viewMode === 'isometric');
  const { showPanel, toggleRightSidebar } = useUIStore.getState();
  const t = useTranslation();

  const close = () => {
    toggleRightSidebar();
    requestAnimationFrame(() => document.getElementById(modelView ? `viewer-${tab}-button` : `rail-${tab}`)?.focus());
  };

  if (!open) {
    return (
      <div className="ep-inspector-rail" role="group" aria-label={t('viewer.panels')}>
        {TABS.map(({ id, icon }) => (
          <button
            key={id}
            id={`rail-${id}`}
            type="button"
            className="ep-tool-btn"
            aria-label={t(`tab.${id}`)}
            data-tip={t(`tab.${id}`)}
            data-tip-side="left"
            onClick={() => showPanel(id)}
          ><Icon name={icon} /></button>
        ))}
      </div>
    );
  }

  return (
    <aside
      id="workspace-inspector"
      aria-label={t(`tab.${tab}`)}
      className="ep-inspector"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        close();
      }}
    >
      <div className="ep-inspector-tabs">
        {TABS.map(({ id }) => (
          <button key={id} type="button" aria-pressed={tab === id} className={`ep-tab ep-inspector-tab ${tab === id ? 'active' : ''}`} onClick={() => showPanel(id)}>
            {t(`tab.${id}`)}
          </button>
        ))}
        <button type="button" onClick={close} className="ep-close-btn" aria-label={t('ui.closeInspector')}><Icon name="close" size={16} /></button>
      </div>
      {tab === 'properties' ? <PropertiesPanel /> : tab === 'library' ? <LibraryPanel /> : <LayersPanel />}
    </aside>
  );
}

import { runCommand, shortcutOf } from '@/commands/registry';
import { IconButton } from '@/components/shared/IconButton';
import { useUIStore } from '@/store/ui-store';
import type { ToolType } from '@/types/tools';
import { useTranslation } from '@/utils/i18n';

const GROUPS: ToolType[][] = [
  ['select'],
  ['wall', 'door', 'window', 'room', 'stair'],
  ['stamp', 'shape'],
  ['dimension', 'measure', 'text', 'archline'],
  ['eraser'],
];

/** Drawing tools. A column beside the plan, or a scrolling row on phones. */
export function LeftSidebar() {
  const activeTool = useUIStore((s) => s.activeTool);
  const isMobile = useUIStore((s) => s.isMobile);
  const t = useTranslation();
  return (
    <div className="ep-tools" role="toolbar" aria-label={t('ui.tools')} aria-orientation={isMobile ? 'horizontal' : 'vertical'}>
      {GROUPS.map((group) => (
        <div key={group[0]} className="ep-tools-group">
          {group.map((tool) => (
            <IconButton
              key={tool}
              icon={tool}
              label={t(`tool.${tool}`)}
              shortcut={shortcutOf(`tool.${tool}`)}
              active={activeTool === tool}
              onClick={() => runCommand(`tool.${tool}`)}
              tip={isMobile ? 'bottom' : 'right'}
              size={20}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

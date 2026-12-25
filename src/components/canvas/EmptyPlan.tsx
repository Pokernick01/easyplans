import { runCommand, shortcutOf } from '@/commands/registry';
import { openSamplePlan } from '@/commands/sample';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';

/** First steps on a blank floor. Goes away as soon as a drawing tool is picked. */
export function EmptyPlan() {
  const empty = useProjectStore(({ project }) => Object.keys(project.floors[project.activeFloorIndex]?.elements ?? {}).length === 0);
  const blankProject = useProjectStore(({ project }) => project.floors.every((floor) => !Object.keys(floor.elements).length));
  const overWalls = useProjectStore(({ project }) => (
    Object.values(project.floors[project.activeFloorIndex - 1]?.elements ?? {}).some((el) => el.type === 'wall' && el.visible)
  ));
  const showBelow = useUIStore((s) => s.showFloorBelow);
  const idle = useUIStore((s) => s.activeTool === 'select');
  const t = useTranslation();
  if (!empty || !idle) return null;
  const drawWalls = (mode: 'line' | 'rect') => {
    useUIStore.getState().setWallMode(mode);
    runCommand('tool.wall');
  };
  return (
    <div className="ep-empty-plan">
      <h2>{t(blankProject ? 'empty.title' : 'empty.floorTitle')}</h2>
      <p>{t(overWalls && showBelow ? 'empty.floorBody' : 'empty.body')}</p>
      <div>
        {overWalls && <button type="button" className="ep-btn-primary" onClick={() => runCommand('plan.copyWallsBelow')}>{t('empty.copyWalls')}</button>}
        <button type="button" className={overWalls ? 'ep-btn-secondary' : 'ep-btn-primary'} onClick={() => drawWalls('line')}>{t('empty.walls')} <kbd>{shortcutOf('tool.wall')}</kbd></button>
        <button type="button" className="ep-btn-secondary" onClick={() => drawWalls('rect')}>{t('empty.rectangle')}</button>
        {blankProject && <button type="button" className="ep-btn-secondary" onClick={openSamplePlan}>{t('empty.sample')}</button>}
      </div>
    </div>
  );
}

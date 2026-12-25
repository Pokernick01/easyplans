import { useMemo } from 'react';
import { zoomToSelection } from '@/commands/plan';
import { runCommand } from '@/commands/registry';
import { Icon } from '@/components/shared/icons';
import { MaterialSelect } from '@/components/shared/MaterialSelect';
import { UnitNumberInput } from '@/components/shared/UnitNumberInput';
import { floorTotals, openingSchedule, roomSchedule, toCSV } from '@/engine/schedules/schedules';
import { downloadBlob, toFileName } from '@/store/project-file';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { floorMaterials } from '@/types/materials';
import { formatAreaInUnit, formatDimension, formatInUnit } from '@/utils/units';
import { useTranslation } from '@/utils/i18n';
import { ReadOnly, Section } from './fields';

/** Shown while nothing is selected: the floor itself, its rooms and its openings. */
export function FloorPanel() {
  const index = useProjectStore((s) => s.project.activeFloorIndex);
  const floor = useProjectStore((s) => s.project.floors[s.project.activeFloorIndex]);
  const projectName = useProjectStore((s) => s.project.name);
  const unit = useProjectStore((s) => s.project.displayUnit);
  const t = useTranslation();
  const elements = floor?.elements;
  const { rooms, openings, totals } = useMemo(() => ({
    rooms: roomSchedule(elements ?? {}),
    openings: openingSchedule(elements ?? {}),
    totals: floorTotals(elements ?? {}),
  }), [elements]);
  if (!floor) return null;

  const show = (ids: string[]) => {
    useUIStore.getState().select(ids);
    if (useUIStore.getState().viewMode === 'plan') zoomToSelection();
  };

  function exportSchedules() {
    const text = toCSV([
      [t('schedule.rooms')],
      [t('field.label'), `${t('field.area')} (m²)`, `${t('readout.perimeter')} (m)`],
      ...rooms.map((room) => [room.name, room.area, room.perimeter]),
      [t('readout.total'), totals.area, totals.perimeter],
      [],
      [t('schedule.openings')],
      ['', t('field.style'), `${t('field.width')} (m)`, `${t('field.height')} (m)`, `${t('field.sillHeight')} (m)`, t('schedule.quantity')],
      ...openings.map((row) => [
        `${t(`schedule.${row.type}`)}${row.number}`, `${t(`prop.${row.type}`)} ${t(`${row.type}Style.${row.style}`).toLowerCase()}`,
        row.width, row.height, row.sill ?? '', row.ids.length,
      ]),
    ]);
    downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${toFileName(`${projectName} ${floor.name}`)}.csv`);
  }

  return (
    <div className="ep-panel-scroll">
      <header className="ep-panel-title">
        <Icon name="layers" size={18} />
        <h2>{floor.name}</h2>
      </header>
      <div className="ep-panel-fields">
        <Section title={t('section.floor')}>
          <UnitNumberInput label={t('ui.floorHeight')} value={floor.height} min={1.5} max={20} onChange={(height) => useProjectStore.getState().setFloorHeight(index, height)} />
          <MaterialSelect label={t('material.defaultFloor')} value={floor.material} options={floorMaterials} onChange={(material) => useProjectStore.getState().setFloorMaterial(index, material)} />
          <ReadOnly label={t('ui.totalArea')} value={formatAreaInUnit(totals.area, unit)} />
          <ReadOnly label={t('field.wallLength')} value={formatInUnit(totals.wallLength, unit)} />
        </Section>

        <Section title={t('schedule.rooms')}>
          {rooms.length ? (
            <table className="ep-table">
              <thead><tr><th scope="col">{t('field.label')}</th><th scope="col">{t('field.area')}</th></tr></thead>
              <tbody>
                {rooms.map((room) => (
                  <tr key={room.id}>
                    <td><button type="button" className="ep-link" onClick={() => show([room.id])}>{room.name || t('prop.room')}</button></td>
                    <td>{formatAreaInUnit(room.area, unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <>
              <p className="ep-note">{t('schedule.noRooms')}</p>
              <button type="button" className="ep-btn-secondary" onClick={() => runCommand('plan.rooms')}>{t('command.detectRooms')}</button>
            </>
          )}
        </Section>

        {openings.length > 0 && (
          <Section title={t('schedule.openings')}>
            <table className="ep-table">
              <thead>
                <tr><th scope="col">{t('field.style')}</th><th scope="col">{t('schedule.size')}</th><th scope="col">{t('schedule.quantity')}</th></tr>
              </thead>
              <tbody>
                {openings.map((row) => (
                  <tr key={`${row.type}${row.number}`}>
                    <td>
                      <button type="button" className="ep-link" onClick={() => show(row.ids)}>
                        {t(`schedule.${row.type}`)}{row.number} {t(`${row.type}Style.${row.style}`).toLowerCase()}
                      </button>
                    </td>
                    <td>{formatDimension(row.width, unit)} × {formatDimension(row.height, unit)}</td>
                    <td>{row.ids.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}
        {(rooms.length > 0 || openings.length > 0) && (
          <button type="button" className="ep-btn-secondary ep-with-icon" onClick={exportSchedules}>
            <Icon name="table" size={16} />{t('schedule.export')}
          </button>
        )}
      </div>
    </div>
  );
}

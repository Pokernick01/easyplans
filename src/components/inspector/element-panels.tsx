import type { ReactNode } from 'react';
import type {
  AnyElement, ArchLine, ArchLineStyle, DimensionLine, Door, DoorStyle, FillPattern, FurnitureItem, Room, Shape, ShapeKind,
  Stair, StairStyle, TextLabel, Wall, WallFillPattern, Window, WindowStyle,
} from '@/types/elements';
import type { Point } from '@/types/geometry';
import { doorMaterials, floorMaterials, glazingMaterials, wallMaterials, windowMaterials } from '@/types/materials';
import { MaterialSelect } from '@/components/shared/MaterialSelect';
import { NumberInput } from '@/components/shared/NumberInput';
import { UnitNumberInput } from '@/components/shared/UnitNumberInput';
import type { Elements, Patches } from '@/engine/geometry/floor-edits';
import { clampOpening, moveWallEnd } from '@/engine/geometry/floor-edits';
import { segmentLength } from '@/engine/math/line';
import { polygonPerimeter } from '@/engine/math/polygon';
import { activeFloor } from '@/commands/edit';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { formatAreaInUnit, formatInUnit } from '@/utils/units';
import { withHex } from '@/utils/css-color';
import { useTranslation } from '@/utils/i18n';
import { CheckField, ColorField, RangeField, ReadOnly, Section, SelectField, SwitchField } from './fields';
import { shared } from './shared-value';

const DOOR_STYLES: DoorStyle[] = ['single', 'double', 'sliding', 'pocket', 'folding', 'revolving'];
const WINDOW_STYLES: WindowStyle[] = ['single', 'double', 'sliding', 'fixed', 'casement', 'awning'];
const STAIR_STYLES: StairStyle[] = ['straight', 'l-shaped', 'u-shaped', 'spiral', 'winder', 'curved'];
const LINE_STYLES: ArchLineStyle[] = ['colindancia', 'limite-lote', 'eje', 'setback', 'center'];
const SHAPE_KINDS: ShapeKind[] = ['rectangle', 'circle', 'triangle'];
const WALL_PATTERNS: WallFillPattern[] = [
  'solid', 'brick', 'concrete', 'stone', 'hatch', 'crosshatch', 'drywall', 'block', 'stucco', 'plaster',
];
const ROOM_PATTERNS: FillPattern[] = [
  'solid', 'hatch', 'tile', 'wood', 'stone', 'brick', 'marble', 'concrete', 'ceramic', 'parquet', 'herringbone', 'hexagonal',
  'carpet', 'grass', 'granite',
];

const DEGREES = 180 / Math.PI;
const normalize = (angle: number) => ((angle % 360) + 360) % 360;
const angleOf = (line: { start: Point; end: Point }) =>
  Math.round(normalize(-Math.atan2(line.end.y - line.start.y, line.end.x - line.start.x) * DEGREES) * 10) / 10;

/** Apply a change to every selected element as one undo step. */
function patchAll<T extends AnyElement>(items: T[], change: Partial<T> | ((item: T, elements: Elements) => Partial<T>)): void {
  const { index, elements } = activeFloor();
  const patches = Object.fromEntries(items.map((item) => [item.id, typeof change === 'function' ? change(item, elements) : change]));
  useProjectStore.getState().updateElements(index, patches as Patches);
}

interface PanelProps<T> { items: T[] }

/** End point of a line for a new length or drawing angle, with the start fixed. */
function polarEnd(line: { start: Point; end: Point }, length: number, angle: number): Point {
  return {
    x: line.start.x + Math.cos(-angle / DEGREES) * length,
    y: line.start.y + Math.sin(-angle / DEGREES) * length,
  };
}

/** Length, angle and end points of a single line-like element. */
function LineGeometry({ line, onMove }: {
  line: { start: Point; end: Point }; onMove: (which: 'start' | 'end', to: Point) => void;
}) {
  const t = useTranslation();
  return (
    <>
      <UnitNumberInput
        label={t('field.length')}
        value={segmentLength(line)}
        min={0.01}
        max={1000}
        onChange={(length) => onMove('end', polarEnd(line, length, -Math.atan2(line.end.y - line.start.y, line.end.x - line.start.x) * DEGREES))}
      />
      <NumberInput
        label={t('field.angle')}
        value={angleOf(line)}
        unit="°"
        step={1}
        onChange={(angle) => onMove('end', polarEnd(line, segmentLength(line), angle))}
      />
      <UnitNumberInput label={t('field.startX')} value={line.start.x} onChange={(x) => onMove('start', { ...line.start, x })} />
      <UnitNumberInput label={t('field.startY')} value={line.start.y} onChange={(y) => onMove('start', { ...line.start, y })} />
      <UnitNumberInput label={t('field.endX')} value={line.end.x} onChange={(x) => onMove('end', { ...line.end, x })} />
      <UnitNumberInput label={t('field.endY')} value={line.end.y} onChange={(y) => onMove('end', { ...line.end, y })} />
    </>
  );
}

function PositionFields({ items }: { items: Array<FurnitureItem | TextLabel | Stair | Shape> }) {
  const t = useTranslation();
  const [only] = items;
  return (
    <>
      {items.length === 1 && (
        <>
          <UnitNumberInput label="X" value={only.position.x} onChange={(x) => patchAll(items, { position: { ...only.position, x } })} />
          <UnitNumberInput label="Y" value={only.position.y} onChange={(y) => patchAll(items, { position: { ...only.position, y } })} />
        </>
      )}
      <NumberInput
        label={t('field.rotation')}
        value={shared(items, (item) => normalize(item.rotation ?? 0))}
        unit="°"
        step={15}
        onChange={(rotation) => patchAll(items, { rotation: normalize(rotation) })}
      />
    </>
  );
}

function WallPanel({ items }: PanelProps<Wall>) {
  const t = useTranslation();
  const setWallDefaults = useUIStore((s) => s.setWallDefaults);
  const [only] = items;
  // New walls follow the last wall edited here.
  const update = (change: Partial<Pick<Wall, 'thickness' | 'height' | 'color' | 'fillColor' | 'fillPattern'>>) => {
    patchAll(items, change);
    setWallDefaults(change);
  };
  return (
    <>
      <Section title={t('section.size')}>
        <UnitNumberInput label={t('field.thickness')} value={shared(items, (wall) => wall.thickness)} min={0.03} max={1.5} onChange={(thickness) => update({ thickness })} />
        <UnitNumberInput label={t('field.height')} value={shared(items, (wall) => wall.height)} min={0.1} max={20} onChange={(height) => update({ height })} />
        {items.length === 1
          ? <LineGeometry line={only} onMove={(which, to) => {
              const { index, elements } = activeFloor();
              useProjectStore.getState().updateElements(index, moveWallEnd(elements, only.id, which, to));
            }} />
          : <TotalLength items={items} />}
      </Section>
      <Section title={t('section.appearance')}>
        <SelectField label={t('field.wallPattern')} value={shared(items, (wall) => wall.fillPattern || 'solid')} options={WALL_PATTERNS} text={(id) => t(`wallPattern.${id}`)} onChange={(fillPattern) => update({ fillPattern })} />
        <ColorField label={t('field.fillColor')} value={shared(items, (wall) => wall.fillColor)} onChange={(fillColor) => update({ fillColor })} />
        <ColorField label={t('field.strokeColor')} value={shared(items, (wall) => wall.color)} onChange={(color) => update({ color })} />
        <MaterialSelect label={t('material.finish')} value={shared(items, (wall) => wall.material) ?? undefined} options={wallMaterials} onChange={(material) => patchAll(items, { material })} />
      </Section>
    </>
  );
}

function TotalLength({ items }: { items: Array<{ start: Point; end: Point }> }) {
  const t = useTranslation();
  const unit = useProjectStore((s) => s.project.displayUnit);
  return <ReadOnly label={t('field.totalLength')} value={formatInUnit(items.reduce((sum, item) => sum + segmentLength(item), 0), unit)} />;
}

/** Distances from the opening to both ends of its wall. */
function OpeningPosition({ item }: { item: Door | Window }) {
  const t = useTranslation();
  const wall = useProjectStore(({ project }) => project.floors[project.activeFloorIndex]?.elements[item.wallId]);
  if (wall?.type !== 'wall') return null;
  const length = segmentLength(wall);
  const place = (center: number) =>
    patchAll([item], { position: clampOpening(center / length, item.width, length) } as Partial<Door | Window>);
  return (
    <>
      <UnitNumberInput label={t('field.fromStart')} value={item.position * length - item.width / 2} min={0} max={length} onChange={(gap) => place(gap + item.width / 2)} />
      <UnitNumberInput label={t('field.fromEnd')} value={(1 - item.position) * length - item.width / 2} min={0} max={length} onChange={(gap) => place(length - gap - item.width / 2)} />
    </>
  );
}

/** A wider opening may need to slide to stay inside its wall. */
function resizeOpening<T extends Door | Window>(items: T[], width: number): void {
  patchAll(items, (item, elements) => {
    const wall = elements[item.wallId];
    const position = wall?.type === 'wall' ? clampOpening(item.position, width, segmentLength(wall)) : item.position;
    return { width, position } as Partial<T>;
  });
}

function DoorPanel({ items }: PanelProps<Door>) {
  const t = useTranslation();
  const outside = (door: Door) => (door.swing === 'right') !== Boolean(door.flipSide);
  return (
    <>
      <Section title={t('section.size')}>
        <SelectField label={t('field.style')} value={shared(items, (door) => door.doorStyle || 'single')} options={DOOR_STYLES} text={(id) => t(`doorStyle.${id}`)} onChange={(doorStyle) => patchAll(items, { doorStyle })} />
        <UnitNumberInput label={t('field.width')} value={shared(items, (door) => door.width)} min={0.3} max={6} onChange={(width) => resizeOpening(items, width)} />
        <UnitNumberInput label={t('field.height')} value={shared(items, (door) => door.height)} min={0.5} max={6} onChange={(height) => patchAll(items, { height })} />
        {items.length === 1 && <OpeningPosition item={items[0]} />}
      </Section>
      <Section title={t('section.opening')}>
        <SwitchField
          label={t('field.side')}
          value={shared(items, (door) => (outside(door) ? 'b' : 'a'))}
          options={['a', 'b'] as const}
          text={(side) => t(`side.${side}`)}
          onChange={(side) => patchAll(items, (door) => ({ flipSide: outside(door) === (side === 'b') ? door.flipSide : !door.flipSide }))}
        />
        <SwitchField label={t('field.hinge')} value={shared(items, (door) => door.hinge ?? 'start')} options={['start', 'end'] as const} text={(hinge) => t(`hinge.${hinge}`)} onChange={(hinge) => patchAll(items, { hinge })} />
        <RangeField label={t('field.openAngle')} value={shared(items, (door) => door.openAngle)} min={5} max={180} step={5} format={(angle) => `${angle}°`} onChange={(openAngle) => patchAll(items, { openAngle })} />
        <MaterialSelect label={t('material.finish')} value={shared(items, (door) => door.material) ?? undefined} options={doorMaterials} onChange={(material) => patchAll(items, { material })} />
      </Section>
    </>
  );
}

function WindowPanel({ items }: PanelProps<Window>) {
  const t = useTranslation();
  return (
    <>
      <Section title={t('section.size')}>
        <SelectField label={t('field.style')} value={shared(items, (win) => win.windowStyle || 'single')} options={WINDOW_STYLES} text={(id) => t(`windowStyle.${id}`)} onChange={(windowStyle) => patchAll(items, { windowStyle })} />
        <UnitNumberInput label={t('field.width')} value={shared(items, (win) => win.width)} min={0.3} max={12} onChange={(width) => resizeOpening(items, width)} />
        <UnitNumberInput label={t('field.height')} value={shared(items, (win) => win.height)} min={0.2} max={6} onChange={(height) => patchAll(items, { height })} />
        <UnitNumberInput label={t('field.sillHeight')} value={shared(items, (win) => win.sillHeight)} min={0} max={5} onChange={(sillHeight) => patchAll(items, { sillHeight })} />
        {items.length === 1 && <OpeningPosition item={items[0]} />}
      </Section>
      <Section title={t('section.appearance')}>
        <MaterialSelect label={t('material.frame')} value={shared(items, (win) => win.material) ?? undefined} options={windowMaterials} onChange={(material) => patchAll(items, { material })} />
        <MaterialSelect label={t('material.glazing')} value={shared(items, (win) => win.glazing) ?? undefined} options={glazingMaterials} onChange={(glazing) => patchAll(items, { glazing })} />
      </Section>
    </>
  );
}

/** Commits on blur or Enter, so typing is one undo step. */
function TextField({ label, value, multiline, onCommit }: {
  label: string; value: string; multiline?: boolean; onCommit: (value: string) => void;
}) {
  const props = {
    className: 'ep-input',
    defaultValue: value,
    onBlur: (event: { target: { value: string } }) => { if (event.target.value !== value) onCommit(event.target.value); },
  };
  return (
    <label className={`ep-field${multiline ? ' is-stacked' : ''}`}>
      <span>{label}</span>
      {multiline
        ? <textarea key={value} rows={Math.min(6, value.split('\n').length + 1)} {...props} />
        : <input key={value} type="text" {...props} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />}
    </label>
  );
}

function RoomPanel({ items }: PanelProps<Room>) {
  const t = useTranslation();
  const unit = useProjectStore((s) => s.project.displayUnit);
  const sum = (get: (room: Room) => number) => items.reduce((total, room) => total + get(room), 0);
  return (
    <>
      <Section title={t('section.room')}>
        {items.length === 1 && <TextField label={t('field.label')} value={items[0].label} onCommit={(label) => patchAll(items, { label: label.trim() })} />}
        <ReadOnly label={t('field.area')} value={formatAreaInUnit(sum((room) => room.area), unit)} />
        <ReadOnly label={t('readout.perimeter')} value={formatInUnit(sum((room) => room.perimeter ?? polygonPerimeter(room.polygon)), unit)} />
      </Section>
      <Section title={t('section.appearance')}>
        <SelectField label={t('field.pattern')} value={shared(items, (room) => room.fillPattern || 'solid')} options={ROOM_PATTERNS} text={(id) => t(`roomPattern.${id}`)} onChange={(fillPattern) => patchAll(items, { fillPattern })} />
        <ColorField label={t('field.color')} value={shared(items, (room) => room.color)} onChange={(hex) => patchAll(items, (room) => ({ color: withHex(room.color, hex) }))} />
        <MaterialSelect label={t('material.floorFinish')} value={shared(items, (room) => room.material) ?? undefined} options={floorMaterials} defaultLabel={t('material.inheritFloor')} onChange={(material) => patchAll(items, { material })} />
      </Section>
    </>
  );
}

function FurniturePanel({ items }: PanelProps<FurnitureItem>) {
  const t = useTranslation();
  return (
    <>
      <Section title={t('section.size')}>
        <UnitNumberInput label={t('field.width')} value={shared(items, (item) => item.width)} min={0.05} max={30} onChange={(width) => patchAll(items, { width })} />
        <UnitNumberInput label={t('field.depth')} value={shared(items, (item) => item.depth)} min={0.05} max={30} onChange={(depth) => patchAll(items, { depth })} />
        <RangeField label={t('field.scale')} value={shared(items, (item) => item.scale)} min={0.1} max={3} step={0.1} format={(scale) => `${Math.round(scale * 100)}%`} onChange={(scale) => patchAll(items, { scale })} />
        <PositionFields items={items} />
      </Section>
      <Section title={t('section.appearance')}>
        <CheckField label={t('field.mirrored')} value={shared(items, (item) => Boolean(item.flipped))} onChange={(flipped) => patchAll(items, { flipped })} />
        <ColorField
          label={t('field.color')}
          value={shared(items, (item) => item.color ?? '#000000')}
          onChange={(color) => patchAll(items, { color })}
          reset={items.some((item) => item.color) ? { label: t('ui.reset'), run: () => patchAll(items, { color: undefined }) } : undefined}
        />
      </Section>
    </>
  );
}

function TextPanel({ items }: PanelProps<TextLabel>) {
  const t = useTranslation();
  return (
    <Section title={t('prop.text')}>
      {items.length === 1 && <TextField multiline label={t('field.text')} value={items[0].text} onCommit={(text) => { if (text.trim()) patchAll(items, { text }); }} />}
      <NumberInput label={t('field.fontSize')} value={shared(items, (item) => item.fontSize)} unit="cm" min={2} max={500} step={1} onChange={(fontSize) => patchAll(items, { fontSize })} />
      <ColorField label={t('field.color')} value={shared(items, (item) => item.color)} onChange={(color) => patchAll(items, { color })} />
      <PositionFields items={items} />
    </Section>
  );
}

function DimensionPanel({ items }: PanelProps<DimensionLine>) {
  const t = useTranslation();
  return (
    <Section title={t('section.size')}>
      <UnitNumberInput label={t('field.offset')} value={shared(items, (item) => item.offset)} min={-50} max={50} onChange={(offset) => patchAll(items, { offset })} />
      {items.length === 1
        ? <LineGeometry line={items[0]} onMove={(which, to) => patchAll(items, { [which]: to })} />
        : <TotalLength items={items} />}
    </Section>
  );
}

function ArchLinePanel({ items }: PanelProps<ArchLine>) {
  const t = useTranslation();
  return (
    <Section title={t('section.size')}>
      <SelectField label={t('field.style')} value={shared(items, (item) => item.lineStyle)} options={LINE_STYLES} text={(id) => t(`archStyle.${id}`)} onChange={(lineStyle) => patchAll(items, { lineStyle })} />
      <NumberInput label={t('field.lineWeight')} value={shared(items, (item) => item.lineWeight)} unit="px" min={0.5} max={10} step={0.5} onChange={(lineWeight) => patchAll(items, { lineWeight })} />
      {items.length === 1
        ? <LineGeometry line={items[0]} onMove={(which, to) => patchAll(items, { [which]: to })} />
        : <TotalLength items={items} />}
    </Section>
  );
}

/** Compares a stair with the height it has to climb and with the 2R + G comfort rule. */
function StairCheck({ stair }: { stair: Stair }) {
  const t = useTranslation();
  const unit = useProjectStore((s) => s.project.displayUnit);
  const floorHeight = useProjectStore(({ project }) => project.floors[project.activeFloorIndex]?.height ?? 0);
  const rise = stair.treads * stair.riserHeight;
  const going = stair.length / stair.treads;
  const reaches = Math.abs(rise - floorHeight) < 0.02;
  const step = 2 * stair.riserHeight + going;
  const comfortable = step >= 0.6 && step <= 0.66 && stair.riserHeight <= 0.19;
  return (
    <Section title={t('section.stairCheck')}>
      <ReadOnly label={t('stairCheck.rise')} value={formatInUnit(rise, unit)} />
      {!reaches && (
        <p className="ep-note is-warning">
          {t('stairCheck.heightMismatch')} {formatInUnit(floorHeight, unit)}.{' '}
          <button type="button" className="ep-link" onClick={() => {
            const treads = Math.max(3, Math.round(floorHeight / 0.175));
            patchAll([stair], { treads, riserHeight: Math.round((floorHeight / treads) * 1e4) / 1e4 });
          }}>{t('stairCheck.fit')}</button>
        </p>
      )}
      {stair.stairStyle === 'straight' && (
        <>
          <ReadOnly label={t('stairCheck.going')} value={formatInUnit(going, unit)} />
          <p className={`ep-note${comfortable ? '' : ' is-warning'}`}>{t(comfortable ? 'stairCheck.comfortable' : 'stairCheck.uncomfortable')}</p>
        </>
      )}
    </Section>
  );
}

function StairPanel({ items }: PanelProps<Stair>) {
  const t = useTranslation();
  return (
    <>
      <Section title={t('section.size')}>
        <SelectField label={t('field.style')} value={shared(items, (item) => item.stairStyle)} options={STAIR_STYLES} text={(id) => t(`stairStyle.${id}`)} onChange={(stairStyle) => patchAll(items, { stairStyle })} />
        <UnitNumberInput label={t('field.width')} value={shared(items, (item) => item.width)} min={0.4} max={10} onChange={(width) => patchAll(items, { width })} />
        <UnitNumberInput label={t('field.length')} value={shared(items, (item) => item.length)} min={0.4} max={20} onChange={(length) => patchAll(items, { length })} />
        <NumberInput label={t('field.treads')} value={shared(items, (item) => item.treads)} min={3} max={40} step={1} onChange={(treads) => patchAll(items, { treads: Math.round(treads) })} />
        <UnitNumberInput label={t('field.riserHeight')} value={shared(items, (item) => item.riserHeight)} min={0.1} max={0.3} onChange={(riserHeight) => patchAll(items, { riserHeight })} />
        <SwitchField label={t('field.direction')} value={shared(items, (item) => item.direction)} options={['up', 'down'] as const} text={(id) => t(`stairDir.${id}`)} onChange={(direction) => patchAll(items, { direction })} />
        <PositionFields items={items} />
      </Section>
      {items.length === 1 && <StairCheck stair={items[0]} />}
    </>
  );
}

function ShapePanel({ items }: PanelProps<Shape>) {
  const t = useTranslation();
  const setShapeDefaults = useUIStore((s) => s.setShapeDefaults);
  const update = (change: Partial<Pick<Shape, 'filled' | 'fillColor' | 'strokeColor' | 'strokeWidth'>>) => {
    patchAll(items, change);
    setShapeDefaults(change);
  };
  return (
    <>
      <Section title={t('section.size')}>
        <SelectField label={t('field.shapeKind')} value={shared(items, (item) => item.shapeKind)} options={SHAPE_KINDS} text={(id) => t(`shapeKind.${id}`)} onChange={(shapeKind) => patchAll(items, { shapeKind })} />
        <UnitNumberInput label={t('field.width')} value={shared(items, (item) => item.width)} min={0.01} max={200} onChange={(width) => patchAll(items, { width })} />
        <UnitNumberInput label={t('field.height')} value={shared(items, (item) => item.height)} min={0.01} max={200} onChange={(height) => patchAll(items, { height })} />
        <PositionFields items={items} />
      </Section>
      <Section title={t('section.appearance')}>
        <CheckField label={t('field.filled')} value={shared(items, (item) => item.filled)} onChange={(filled) => update({ filled })} />
        {items.some((item) => item.filled) && <ColorField label={t('field.fillColor')} value={shared(items, (item) => item.fillColor)} onChange={(fillColor) => update({ fillColor })} />}
        <ColorField label={t('field.strokeColor')} value={shared(items, (item) => item.strokeColor)} onChange={(strokeColor) => update({ strokeColor })} />
        <UnitNumberInput label={t('field.strokeWidth')} value={shared(items, (item) => item.strokeWidth)} min={0.002} max={0.5} onChange={(strokeWidth) => update({ strokeWidth })} />
      </Section>
    </>
  );
}

/** Fields for a selection of one kind. */
export function ElementPanel({ items }: { items: AnyElement[] }): ReactNode {
  switch (items[0].type) {
    case 'wall': return <WallPanel items={items as Wall[]} />;
    case 'door': return <DoorPanel items={items as Door[]} />;
    case 'window': return <WindowPanel items={items as Window[]} />;
    case 'room': return <RoomPanel items={items as Room[]} />;
    case 'furniture': return <FurniturePanel items={items as FurnitureItem[]} />;
    case 'text': return <TextPanel items={items as TextLabel[]} />;
    case 'dimension': return <DimensionPanel items={items as DimensionLine[]} />;
    case 'archline': return <ArchLinePanel items={items as ArchLine[]} />;
    case 'stair': return <StairPanel items={items as Stair[]} />;
    case 'shape': return <ShapePanel items={items as Shape[]} />;
  }
}

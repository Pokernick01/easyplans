import { generateId } from '@/utils/id';
import { DEFAULT_FLOOR_HEIGHT } from '@/utils/constants';
import { DISPLAY_UNITS } from '@/utils/units';
import { t } from '@/utils/i18n';
import type { Project, Floor } from '@/types/project';
import type { AnyElement } from '@/types/elements';
import type { Point } from '@/types/geometry';

const directions = ['north', 'south', 'east', 'west'];

const isPoint = (value: unknown): value is Point =>
  typeof value === 'object' && value !== null &&
  Number.isFinite((value as Point).x) && Number.isFinite((value as Point).y);

/** Bring an element from an older or hand-edited file up to the current shape. */
function normalizeElement(raw: AnyElement, floorIndex: number): AnyElement | null {
  const el = { ...raw, floorIndex, locked: raw.locked ?? false, visible: raw.visible ?? true } as AnyElement;
  switch (el.type) {
    case 'wall':
      if (!isPoint(el.start) || !isPoint(el.end)) return null;
      return { ...el, fillPattern: el.fillPattern || 'solid', openings: el.openings ?? [] };
    case 'dimension':
    case 'archline':
      return isPoint(el.start) && isPoint(el.end) ? el : null;
    case 'furniture':
    case 'text':
    case 'stair':
    case 'shape': {
      // Early versions could store a snap result here instead of a point.
      const position = isPoint(el.position) ? el.position : (el.position as { point?: Point } | undefined)?.point;
      return isPoint(position) ? { ...el, position } : null;
    }
    case 'room':
      return Array.isArray(el.polygon) && el.polygon.length >= 3 && el.polygon.every(isPoint)
        ? { ...el, wallIds: el.wallIds ?? [], fillPattern: el.fillPattern || 'solid' }
        : null;
    case 'door':
    case 'window':
      return typeof el.wallId === 'string' && Number.isFinite(el.position) ? el : null;
    default:
      return null;
  }
}

function normalizeFloor(raw: Floor, index: number): Floor {
  const elements: Record<string, AnyElement> = {};
  for (const [id, value] of Object.entries(raw.elements ?? {})) {
    const el = value && normalizeElement({ ...value, id }, index);
    if (el) elements[id] = el;
  }
  return {
    ...raw,
    id: raw.id || generateId(),
    name: raw.name || (index ? `${t('floor.level')} ${index}` : t('floor.ground')),
    level: raw.level ?? index,
    height: raw.height || DEFAULT_FLOOR_HEIGHT,
    elements,
  };
}

/** Early versions wrote text in white, which cannot be seen on the paper. */
function inkOldText(floor: Floor): Floor {
  const elements = Object.fromEntries(Object.entries(floor.elements).map(([id, el]) =>
    [id, el.type === 'text' && el.color?.toLowerCase() === '#ffffff' ? { ...el, color: '#2c2c2c' } : el]));
  return { ...floor, elements };
}

/** Fill in fields that older files do not have, without touching the input. */
export function normalizeProject(data: Project): Project {
  const north = Number.isFinite(data.northAngle) ? data.northAngle : 0;
  const now = new Date().toISOString();
  return {
    ...data,
    id: data.id || generateId(),
    author: data.author ?? '',
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
    units: 'meters',
    displayUnit: DISPLAY_UNITS.includes(data.displayUnit) ? data.displayUnit : 'm',
    scale: data.scale || '1:100',
    paperSize: data.paperSize || 'A4',
    areaBasis: data.areaBasis ?? 'centerline',
    northAngle: ((north % 360) + 360) % 360,
    frontDirection: directions.includes(data.frontDirection) ? data.frontDirection : 'north',
    floors: data.floors.map(normalizeFloor).map((floor) => (data.areaBasis ? floor : inkOldText(floor))),
    activeFloorIndex: Math.min(data.floors.length - 1, Math.max(0, data.activeFloorIndex || 0)),
  };
}

import type { AnyElement, ElementType } from '@/types/elements';
import type { IconName } from '@/components/shared/icons';
import { getStampById } from '@/library';
import { segmentLength } from '@/engine/math/line';
import { formatInUnit } from '@/utils/units';
import type { DisplayUnit } from '@/utils/units';
import type { Language } from '@/utils/i18n';

export const ELEMENT_ICONS: Record<ElementType, IconName> = {
  wall: 'wall', door: 'door', window: 'window', room: 'room', furniture: 'stamp', text: 'text',
  dimension: 'dimension', archline: 'archline', stair: 'stair', shape: 'shape',
};

/** What an element is called in lists. */
export function elementName(el: AnyElement, t: (key: string) => string, language: Language, unit: DisplayUnit): string {
  switch (el.type) {
    case 'room': return el.label || t('prop.room');
    case 'text': return el.text.split('\n')[0] || t('prop.text');
    case 'furniture': {
      const stamp = getStampById(el.stampId);
      return stamp ? (language === 'es' ? stamp.nameEs : stamp.name) : t('prop.furniture');
    }
    case 'wall':
    case 'dimension': return `${t(`prop.${el.type}`)} ${formatInUnit(segmentLength(el), unit)}`;
    case 'archline': return t(`archStyle.${el.lineStyle}`);
    case 'door':
    case 'window': return `${t(`prop.${el.type}`)} ${formatInUnit(el.width, unit)}`;
    case 'stair': return `${t('prop.stair')} ${t(`stairStyle.${el.stairStyle}`).toLowerCase()}`;
    case 'shape': return t(`shapeKind.${el.shapeKind}`);
  }
}

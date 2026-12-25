import type { Point } from '@/types/geometry';
import type { ReadoutField } from './base-tool';
import { distance } from '@/engine/math/vector';
import { useProjectStore } from '@/store/project-store';
import { formatInUnit, parseLength } from '@/utils/units';
import { t } from '@/utils/i18n';

type Field = 'length' | 'angle';

/** Direction of a line in degrees, counterclockwise from the right as drafters read it. */
export function lineAngle(start: Point, end: Point): number {
  const degrees = (Math.atan2(start.y - end.y, end.x - start.x) * 180) / Math.PI;
  return ((degrees % 360) + 360) % 360;
}

/**
 * Exact lengths and angles typed while a line is being drawn. Digits go to the
 * length, Tab moves to the angle, and whatever is left blank follows the cursor.
 */
export class TypedLine {
  private text: Record<Field, string> = { length: '', angle: '' };
  private field: Field = 'length';

  get active(): boolean {
    return this.text.length !== '' || this.text.angle !== '' || this.field === 'angle';
  }

  clear(): void {
    this.text = { length: '', angle: '' };
    this.field = 'length';
  }

  /** Returns true when the key was part of a number. */
  handleKey(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey) return false;
    if (event.key === 'Tab') {
      this.field = this.field === 'length' ? 'angle' : 'length';
      return true;
    }
    if (event.key === 'Backspace') {
      if (!this.text[this.field]) return this.active;
      this.text[this.field] = this.text[this.field].slice(0, -1);
      return true;
    }
    const continuing = this.text[this.field] !== '';
    // Letters only count after a digit, so shortcuts keep working until then.
    const allowed = this.field === 'angle'
      ? /^[\d.,-]$/
      : continuing ? /^[\d.,'"cmftin ]$/i : /^[\d.,]$/;
    if (!allowed.test(event.key)) return false;
    this.text[this.field] += event.key;
    return true;
  }

  /** Apply the typed values to a line that would otherwise end at `end`. */
  resolve(start: Point, end: Point): Point {
    const { displayUnit } = useProjectStore.getState().project;
    const length = parseLength(this.text.length, displayUnit);
    const angle = this.text.angle ? Number(this.text.angle.replace(',', '.')) : NaN;
    const hasLength = length !== null && length > 0;
    if (!hasLength && !Number.isFinite(angle)) return end;

    const reach = hasLength ? length : distance(start, end);
    const radians = Number.isFinite(angle) ? (-angle * Math.PI) / 180 : Math.atan2(end.y - start.y, end.x - start.x);
    const tidy = (value: number) => Math.round(value * 1e6) / 1e6;
    return { x: tidy(start.x + Math.cos(radians) * reach), y: tidy(start.y + Math.sin(radians) * reach) };
  }

  fields(start: Point, end: Point): ReadoutField[] {
    const { displayUnit } = useProjectStore.getState().project;
    return [
      {
        label: t('readout.length'),
        value: this.text.length || formatInUnit(distance(start, end), displayUnit),
        active: this.active && this.field === 'length',
      },
      {
        label: t('readout.angle'),
        value: this.text.angle || `${lineAngle(start, end).toFixed(1)}°`,
        active: this.field === 'angle',
      },
    ];
  }
}

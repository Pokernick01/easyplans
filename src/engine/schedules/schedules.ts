import type { AnyElement, Door, Room, Window } from '@/types/elements';
import type { Elements } from '@/engine/geometry/floor-edits';
import { polygonPerimeter } from '@/engine/math/polygon';
import { segmentLength } from '@/engine/math/line';

export interface RoomRow {
  id: string;
  name: string;
  /** Square meters. */
  area: number;
  /** Meters. */
  perimeter: number;
}

export function roomSchedule(elements: Elements): RoomRow[] {
  return Object.values(elements)
    .filter((el): el is Room => el.type === 'room' && el.visible)
    .map((room) => ({
      id: room.id,
      name: room.label,
      area: room.area,
      perimeter: room.perimeter ?? polygonPerimeter(room.polygon),
    }));
}

export interface OpeningRow {
  /** D1, D2… for doors and W1, W2… for windows (P and V in Spanish). */
  type: 'door' | 'window';
  number: number;
  style: string;
  width: number;
  height: number;
  sill?: number;
  ids: string[];
}

/** Doors and windows grouped by style and size, largest group first. */
export function openingSchedule(elements: Elements): OpeningRow[] {
  const rows = new Map<string, OpeningRow>();
  const isShown = (el: AnyElement): el is Door | Window => (el.type === 'door' || el.type === 'window') && el.visible;
  for (const el of Object.values(elements).filter(isShown)) {
    const style = el.type === 'door' ? el.doorStyle : el.windowStyle;
    const sill = el.type === 'window' ? el.sillHeight : undefined;
    const key = [el.type, style, el.width.toFixed(3), el.height.toFixed(3), sill?.toFixed(3)].join('|');
    const row = rows.get(key);
    if (row) row.ids.push(el.id);
    else rows.set(key, { type: el.type, number: 0, style, width: el.width, height: el.height, sill, ids: [el.id] });
  }
  const counters = { door: 0, window: 0 };
  return [...rows.values()]
    .sort((a, b) => a.type.localeCompare(b.type) || b.ids.length - a.ids.length || b.width - a.width)
    .map((row) => ({ ...row, number: ++counters[row.type] }));
}

export interface FloorTotals {
  area: number;
  perimeter: number;
  wallLength: number;
}

export function floorTotals(elements: Elements): FloorTotals {
  const rooms = roomSchedule(elements);
  return {
    area: rooms.reduce((sum, room) => sum + room.area, 0),
    perimeter: rooms.reduce((sum, room) => sum + room.perimeter, 0),
    wallLength: Object.values(elements).reduce((sum, el) => sum + (el.type === 'wall' && el.visible ? segmentLength(el) : 0), 0),
  };
}

/** Text for a CSV file that spreadsheets open with accents intact. */
export function toCSV(rows: Array<Array<string | number>>): string {
  const cell = (value: string | number) => {
    if (typeof value === 'number') return String(Math.round(value * 1000) / 1000);
    // A leading = + - or @ would run as a formula in a spreadsheet.
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

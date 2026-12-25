import { describe, expect, it } from 'vitest';
import { box, byId, door, windowOn } from '@/test/plan';
import type { Room } from '@/types/elements';
import { floorTotals, openingSchedule, toCSV } from '@/engine/schedules/schedules';
import { formatDimension, formatInUnit, parseLength } from './units';
import { tintOnPaper } from './colors';
import { parseColor, withHex } from './css-color';
import { commands } from '@/commands/registry';
import { commandWords, searchStamps } from '@/library/search';
import dictionary from './i18n.ts?raw';
import css from '../index.css?raw';

describe('library search', () => {
  it.each([
    ['espejo', 'mirror'], ['couch', 'sofa-2seat'], ['ropero', 'wardrobe'], ['tina', 'bathtub'], ['nevera', 'fridge'], ['alberca', 'pool'],
    ['TELEVISOR', 'tv-stand'], ['lampara techo', 'ceiling-lamp'], ['round table', 'dining-table-round'], ['sofá', 'sofa-2seat'],
  ])('%s finds %s first', (query, id) => {
    expect(searchStamps(query)[0]?.id).toBe(id);
  });

  it('keeps unrelated symbols out', () => {
    expect(searchStamps('xyzzy')).toEqual([]);
    expect(searchStamps('car').every(({ id }) => id.startsWith('car') || id.startsWith('rug'))).toBe(true);
  });

  it('names only commands that exist', () => {
    const ids = new Set(commands.map(({ id }) => id));
    expect(Object.keys(commandWords).filter((id) => !ids.has(id))).toEqual([]);
  });
});

describe('lengths', () => {
  it.each([
    ['3.5', 'm', 3.5], ['3,5 m', 'cm', 3.5], ['350cm', 'm', 3.5], ['350', 'cm', 3.5], ["12'6\"", 'm', 3.81], ["12'6", 'ft-in', 3.81],
    ['6"', 'm', 0.1524], ['-2', 'm', -2],
  ] as const)('reads %s in %s', (text, unit, meters) => {
    expect(parseLength(text, unit)).toBeCloseTo(meters, 6);
  });

  it.each([
    [1, 'm', '1.00'], [1.2, 'm', '1.20'], [1.235, 'm', '1.235'], [1.2, 'cm', '120'], [1.235, 'cm', '123.5'], [1.2, 'mm', '1200'],
    [3.048, 'ft', "10.00'"], [0.3048, 'in', '12"'], [3.81, 'ft-in', "12' 6\""],
  ] as const)('writes %s m on a drawing in %s as %s', (meters, unit, text) => {
    expect(formatDimension(meters, unit)).toBe(text);
  });

  it.each(['', 'abc', '3 4', '1.2.3', '-', '3 kg'])('refuses "%s"', (text) => {
    expect(parseLength(text, 'm')).toBeNull();
  });

  it('never shows twelve inches', () => {
    expect(formatInUnit(0.3047, 'ft-in')).toBe('1\' 0.0"');
    expect(formatInUnit(3.81, 'ft-in')).toBe('12\' 6.0"');
    expect(formatInUnit(1.5, 'm')).toBe('1.500 m');
  });
});

describe('colors', () => {
  it('fit a color picker without losing their transparency', () => {
    expect(parseColor('#abc').hex).toBe('#aabbcc');
    expect(parseColor('rgba(200, 230, 201, 0.5)')).toEqual({ hex: '#c8e6c9', alpha: 0.5 });
    expect(withHex('rgba(1,2,3,0.4)', '#ff0000')).toBe('rgba(255,0,0,0.4)');
    expect(withHex('#123456', '#ff0000')).toBe('#ff0000');
  });
});

describe('schedules', () => {
  it('group openings of the same size', () => {
    const rows = openingSchedule(byId([...box(5, 4), door('a', 'top', 0.2), door('b', 'top', 0.7), door('c', 'left', 0.5, 0.7), windowOn('w', 'left', 0.2)]));
    expect(rows.map(({ type, number, ids }) => [type, number, ids.length])).toEqual([['door', 1, 2], ['door', 2, 1], ['window', 1, 1]]);
  });

  it('add up a floor', () => {
    const room = { id: 'r', type: 'room', visible: true, area: 12, perimeter: 14, polygon: [] } as unknown as Room;
    expect(floorTotals(byId([...box(5, 4), room]))).toEqual({ area: 12, perimeter: 14, wallLength: 18 });
  });

  it('make a safe CSV', () => {
    expect(toCSV([['Sala, comedor', 12.3456], ['=1+1', '"x"']])).toBe('\uFEFF"Sala, comedor",12.346\r\n\'=1+1,"""x"""');
  });
});

describe('interface text and styles', () => {
  const files = import.meta.glob<string>(
    ['../**/*.{ts,tsx}', '!../**/*.test.ts', '!./i18n.ts'], { query: '?raw', import: 'default', eager: true },
  );
  const source = Object.values(files).join('\n');
  const entries = [...dictionary.matchAll(/^ {2}'([\w.-]+)':\s*(.*)$/gm)];
  const keys = entries.map(([, key]) => key);

  it('has every string that t() asks for', () => {
    const used = [...source.matchAll(/\bt\(\s*'([^']+)'\s*\)/g)].map(([, key]) => key);
    const labels = [...source.matchAll(/\blabel: '([a-z]\w*\.[\w.]+)'/g)].map(([, key]) => key);
    expect(used.length).toBeGreaterThan(100);
    expect([...new Set([...used, ...labels])].filter((key) => !keys.includes(key))).toEqual([]);
  });

  it('has no string twice, and each one in both languages', () => {
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
    expect(dictionary.match(/\ben: /g)?.length).toBe(dictionary.match(/\bes: /g)?.length);
  });

  it('defines every ep- class it uses', () => {
    const defined = new Set([...css.matchAll(/\.(ep-[\w-]+)/g)].map(([, name]) => name));
    const used = new Set([...source.matchAll(/(?<![-\w#])(?<!(?:id|htmlFor)=")(ep-[a-z][\w-]*\w)(?![\w-])/g)].map(([, name]) => name));
    expect(defined.size).toBeGreaterThan(100);
    expect([...used].filter((name) => !defined.has(name))).toEqual([]);
  });
});

describe('room color on a solid floor', () => {
  it('mixes a see-through tint with the paper and leaves solid colors alone', () => {
    expect(tintOnPaper('rgba(0,0,0,0.5)', '#ffffff')).toBe('rgb(128,128,128)');
    expect(tintOnPaper('rgba(135,206,235,0.3)')).toBe('rgb(216,235,241)');
    expect(tintOnPaper('#2d6a4f')).toBe('rgb(45,106,79)');
  });
});

import { parseColor } from './css-color';

// ---------------------------------------------------------------------------
// Wall color palette
// ---------------------------------------------------------------------------

export const WALL_COLORS: readonly string[] = [
  '#808080', // Gray (default)
  '#a0a0a0', // Light gray
  '#606060', // Dark gray
  '#8B4513', // Saddle brown
  '#CD853F', // Peru
  '#D2691E', // Chocolate
  '#BC8F8F', // Rosy brown
  '#F5DEB3', // Wheat
] as const;

// ---------------------------------------------------------------------------
// Room color palette (semi-transparent fills with display names)
// ---------------------------------------------------------------------------

export interface RoomColor {
  name: string;
  color: string;
}

export const ROOM_COLORS: readonly RoomColor[] = [
  { name: 'Living Room', color: 'rgba(135,206,235,0.3)' },
  { name: 'Bedroom', color: 'rgba(255,182,193,0.3)' },
  { name: 'Kitchen', color: 'rgba(255,228,181,0.3)' },
  { name: 'Bathroom', color: 'rgba(173,216,230,0.3)' },
  { name: 'Office', color: 'rgba(144,238,144,0.3)' },
  { name: 'Dining', color: 'rgba(255,218,185,0.3)' },
  { name: 'Hallway', color: 'rgba(220,220,220,0.3)' },
  { name: 'Garage', color: 'rgba(169,169,169,0.3)' },
  { name: 'Custom', color: 'rgba(200,200,200,0.3)' },
] as const;

// ---------------------------------------------------------------------------
// Floor pattern / texture names
// ---------------------------------------------------------------------------

export const FLOOR_PATTERNS: readonly string[] = [
  'tile',
  'wood',
  'stone',
  'concrete',
  'carpet',
] as const;

// ---------------------------------------------------------------------------
// UI color tokens
// ---------------------------------------------------------------------------

export interface UiColors {
  background: string;
  sidebar: string;
  panel: string;
  accent: string;
  text: string;
  textMuted: string;
  border: string;
  hover: string;
  active: string;
  selection: string;
}

export const UI_COLORS: UiColors = {
  background: '#1e1e2e',
  sidebar: '#252536',
  panel: '#2a2a3c',
  accent: '#6c63ff',
  text: '#e0e0e0',
  textMuted: '#888899',
  border: '#3a3a4c',
  hover: '#33334a',
  active: '#3d3d5c',
  selection: 'rgba(108,99,255,0.25)',
};


/** Read the RGB channels used for rendering, with a neutral fallback for older files. */
export function parseRgbColor(color: string): [number, number, number] {
  const rgb = color.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (rgb) {
    const channel = (value: string) => Math.min(255, Math.round(Number(value)));
    return [channel(rgb[1]), channel(rgb[2]), channel(rgb[3])];
  }

  const hex = color.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
  if (hex?.length === 3) {
    return [parseInt(hex[0].repeat(2), 16), parseInt(hex[1].repeat(2), 16), parseInt(hex[2].repeat(2), 16)];
  }
  if (hex) {
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  return [200, 200, 200];
}

/** Room colors are see-through tints. On a solid floor they need the paper behind them mixed in. */
export function tintOnPaper(color: string, paper = '#faf8f4'): string {
  const opacity = parseColor(color).alpha;
  const back = parseRgbColor(paper);
  const mixed = parseRgbColor(color).map((channel, i) => Math.round(channel * opacity + back[i] * (1 - opacity)));
  return `rgb(${mixed.join(',')})`;
}

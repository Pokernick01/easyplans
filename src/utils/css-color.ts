/** `<input type="color">` only takes #rrggbb, while fills may be translucent. */

interface Parsed { hex: string; alpha: number }

const toHex = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');

export function parseColor(color: string): Parsed {
  const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(color);
  if (short) return { hex: `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase(), alpha: 1 };
  const long = /^#([\da-f]{6})([\da-f]{2})?$/i.exec(color);
  if (long) return { hex: `#${long[1].toLowerCase()}`, alpha: long[2] ? parseInt(long[2], 16) / 255 : 1 };
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(color);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] ? 100 : 1);
    return { hex: `#${toHex(Number(rgb[1]))}${toHex(Number(rgb[2]))}${toHex(Number(rgb[3]))}`, alpha };
  }
  return { hex: '#000000', alpha: 1 };
}

/** Change the hue of a color and keep how translucent it is. */
export function withHex(color: string, hex: string): string {
  const { alpha } = parseColor(color);
  if (alpha >= 1) return hex;
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `rgba(${channel(1)},${channel(3)},${channel(5)},${Math.round(alpha * 1000) / 1000})`;
}

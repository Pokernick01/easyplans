import type { Point } from '@/types/geometry';
import { parseColor } from '@/utils/css-color';

/**
 * A stand-in for the canvas context that keeps what is drawn as shapes. The
 * plan is drawn once by the same code as on screen, then written as SVG, PDF
 * or DXF without turning into pixels.
 */

export interface Segment {
  c1: Point;
  c2: Point;
  to: Point;
  straight: boolean;
  /** Tangent of a quarter of the sweep, for pieces of a circle. Positive turns from +x to +y. */
  bulge?: number;
}
export interface SubPath { start: Point; segments: Segment[]; closed: boolean }
export interface Paint { color: string; alpha: number }
export interface Stroke extends Paint { width: number; dash: number[]; cap: CanvasLineCap; join: CanvasLineJoin }
export interface Clip { path: SubPath[]; evenOdd: boolean }

interface Placed { layer: string; clips: Clip[] }
export interface PathShape extends Placed { kind: 'path'; path: SubPath[]; fill?: Paint & { evenOdd: boolean }; stroke?: Stroke }
export interface TextShape extends Placed {
  kind: 'text';
  text: string;
  /** Baseline position; `align` says which part of the line sits there. */
  at: Point;
  /** Radians, positive from +x to +y. */
  angle: number;
  size: number;
  bold: boolean;
  weight: number;
  family: string;
  align: 'left' | 'center' | 'right';
  paint: Paint;
}
export interface ImageShape extends Placed { kind: 'image'; image: HTMLCanvasElement; x: number; y: number; width: number; height: number }
export type DrawnShape = PathShape | TextShape | ImageShape;

type Matrix = [number, number, number, number, number, number];

/** The part of the canvas API that plans and symbols are drawn with. */
type DrawingContext = Pick<CanvasRenderingContext2D,
  'save' | 'restore' | 'translate' | 'rotate' | 'scale' | 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'arc' | 'ellipse' |
  'rect' | 'roundRect' | 'quadraticCurveTo' | 'bezierCurveTo' | 'fillRect' | 'strokeRect' | 'setLineDash' | 'getLineDash' |
  'fillText' | 'lineWidth' | 'lineCap' | 'lineJoin' | 'globalAlpha' | 'font' | 'textAlign' | 'textBaseline' | 'fillStyle' | 'strokeStyle'>;

/** How far below the anchor the baseline sits, as a share of the text size. */
const BASELINE: Partial<Record<CanvasTextBaseline, number>> = { top: 0.8, hanging: 0.75, middle: 0.34, bottom: -0.22 };

let measuring: CanvasRenderingContext2D | null | undefined;

function widthOf(text: string, font: string): number {
  if (measuring === undefined) measuring = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!measuring) return text.length * fontOf(font).size * 0.55;
  measuring.font = font;
  return measuring.measureText(text).width;
}

function fontOf(font: string): { size: number; weight: number; family: string } {
  const match = /^(?:(bold|normal|\d{3})\s+)?([\d.]+)px\s+(.+)$/.exec(font.trim());
  if (!match) return { size: 10, weight: 400, family: 'sans-serif' };
  const weight = match[1] === 'bold' ? 700 : Number(match[1]) || 400;
  return { size: Number(match[2]), weight, family: match[3] };
}

export class VectorContext implements DrawingContext {
  readonly shapes: DrawnShape[] = [];
  /** Name given to whatever is drawn next. */
  layer = '';

  lineWidth = 1;
  lineCap: CanvasLineCap = 'butt';
  lineJoin: CanvasLineJoin = 'miter';
  globalAlpha = 1;
  font = '10px sans-serif';
  textAlign: CanvasTextAlign = 'start';
  textBaseline: CanvasTextBaseline = 'alphabetic';
  fillStyle: string | CanvasGradient | CanvasPattern = '#000000';
  strokeStyle: string | CanvasGradient | CanvasPattern = '#000000';

  private dash: number[] = [];
  private matrix: Matrix = [1, 0, 0, 1, 0, 0];
  private clips: Clip[] = [];
  private path: SubPath[] = [];
  private stack: Array<() => void> = [];

  /** This object, typed as the context that drawing functions ask for. */
  get canvas2d(): CanvasRenderingContext2D {
    return this as unknown as CanvasRenderingContext2D;
  }

  save(): void {
    const { lineWidth, lineCap, lineJoin, globalAlpha, font, textAlign, textBaseline, fillStyle, strokeStyle, dash, matrix, clips } = this;
    this.stack.push(() => Object.assign(this, {
      lineWidth, lineCap, lineJoin, globalAlpha, font, textAlign, textBaseline, fillStyle, strokeStyle, dash, matrix, clips,
    }));
  }

  restore(): void {
    this.stack.pop()?.();
  }

  private transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    const [A, B, C, D, E, F] = this.matrix;
    this.matrix = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
  }

  translate(x: number, y: number): void { this.transform(1, 0, 0, 1, x, y); }
  scale(x: number, y: number): void { this.transform(x, 0, 0, y, 0, 0); }
  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.transform(cos, sin, -sin, cos, 0, 0);
  }

  private apply(x: number, y: number): Point {
    const [a, b, c, d, e, f] = this.matrix;
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  }

  /** Length of one unit after the transform. */
  private unit(): number {
    const [a, b, c, d] = this.matrix;
    return Math.sqrt(Math.abs(a * d - b * c));
  }

  beginPath(): void { this.path = []; }

  moveTo(x: number, y: number): void {
    this.path.push({ start: this.apply(x, y), segments: [], closed: false });
  }

  private current(): SubPath | undefined {
    const last = this.path[this.path.length - 1];
    if (!last?.closed) return last;
    // Drawing goes on from where a closed outline began.
    const next: SubPath = { start: last.start, segments: [], closed: false };
    this.path.push(next);
    return next;
  }

  private line(to: Point): void {
    const sub = this.current();
    if (!sub) {
      this.path.push({ start: to, segments: [], closed: false });
      return;
    }
    const from = sub.segments[sub.segments.length - 1]?.to ?? sub.start;
    sub.segments.push({ c1: from, c2: to, to, straight: true });
  }

  lineTo(x: number, y: number): void { this.line(this.apply(x, y)); }

  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void {
    if (!this.current()) this.moveTo(x1, y1);
    this.current()!.segments.push({ c1: this.apply(x1, y1), c2: this.apply(x2, y2), to: this.apply(x, y), straight: false });
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    if (!this.current()) this.moveTo(cx, cy);
    const sub = this.current()!;
    const from = sub.segments[sub.segments.length - 1]?.to ?? sub.start;
    const control = this.apply(cx, cy);
    const to = this.apply(x, y);
    const toward = (end: Point): Point => ({ x: end.x + (control.x - end.x) * (2 / 3), y: end.y + (control.y - end.y) * (2 / 3) });
    sub.segments.push({ c1: toward(from), c2: toward(to), to, straight: false });
  }

  closePath(): void {
    const last = this.path[this.path.length - 1];
    if (last) last.closed = true;
  }

  arc(x: number, y: number, radius: number, start: number, end: number, counterclockwise = false): void {
    this.ellipse(x, y, radius, radius, 0, start, end, counterclockwise);
  }

  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number, counterclockwise = false): void {
    const turn = Math.PI * 2;
    let sweep = end - start;
    if (counterclockwise ? sweep <= -turn : sweep >= turn) sweep = counterclockwise ? -turn : turn;
    else {
      sweep = ((sweep % turn) + turn) % turn;
      if (counterclockwise && sweep > 0) sweep -= turn;
    }
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const at = (px: number, py: number) => this.apply(x + px * rx * cos - py * ry * sin, y + px * rx * sin + py * ry * cos);
    const first = at(Math.cos(start), Math.sin(start));
    if (this.current()) this.line(first);
    else this.path.push({ start: first, segments: [], closed: false });
    if (!sweep) return;

    const [a, b, c, d] = this.matrix;
    const scaleX = Math.hypot(a, b);
    const round = Math.abs(rx - ry) < 1e-9 && Math.abs(scaleX - Math.hypot(c, d)) < 1e-6 * scaleX && Math.abs(a * c + b * d) < 1e-6 * scaleX * scaleX;
    const direction = Math.sign(a * d - b * c) || 1;
    const pieces = Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9);
    const step = sweep / pieces;
    const reach = (4 / 3) * Math.tan(step / 4);
    const sub = this.current()!;
    for (let i = 0; i < pieces; i++) {
      const from = start + i * step;
      const to = from + step;
      sub.segments.push({
        c1: at(Math.cos(from) - reach * Math.sin(from), Math.sin(from) + reach * Math.cos(from)),
        c2: at(Math.cos(to) + reach * Math.sin(to), Math.sin(to) - reach * Math.cos(to)),
        to: at(Math.cos(to), Math.sin(to)),
        straight: false,
        ...(round && { bulge: Math.tan(step / 4) * direction }),
      });
    }
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.moveTo(x, y);
    this.lineTo(x + width, y);
    this.lineTo(x + width, y + height);
    this.lineTo(x, y + height);
    this.closePath();
  }

  roundRect(x: number, y: number, width: number, height: number, radii?: number | DOMPointInit | Iterable<number | DOMPointInit>): void {
    const list = typeof radii === 'object' && radii !== null && Symbol.iterator in radii ? [...radii] : [radii ?? 0];
    const sizes = list.map((radius) => (typeof radius === 'number' ? radius : radius.x ?? 0));
    const [tl, tr = tl, br = tl, bl = tr] = sizes;
    const limit = Math.min(Math.abs(width), Math.abs(height)) / 2;
    const [a, b, c, d] = [tl, tr, br, bl].map((radius) => Math.min(radius, limit));
    const quarter = Math.PI / 2;
    this.moveTo(x + a, y);
    this.lineTo(x + width - b, y);
    if (b) this.arc(x + width - b, y + b, b, -quarter, 0);
    this.lineTo(x + width, y + height - c);
    if (c) this.arc(x + width - c, y + height - c, c, 0, quarter);
    this.lineTo(x + d, y + height);
    if (d) this.arc(x + d, y + height - d, d, quarter, quarter * 2);
    this.lineTo(x, y + a);
    if (a) this.arc(x + a, y + a, a, quarter * 2, quarter * 3);
    this.closePath();
  }

  setLineDash(dash: Iterable<number>): void { this.dash = [...dash]; }
  getLineDash(): number[] { return [...this.dash]; }

  private paint(style: string | CanvasGradient | CanvasPattern): Paint {
    const { hex, alpha } = parseColor(typeof style === 'string' ? style : '#000000');
    return { color: hex, alpha: alpha * this.globalAlpha };
  }

  private snapshot(): SubPath[] {
    return this.path.filter((sub) => sub.segments.length).map((sub) => ({ ...sub, segments: [...sub.segments] }));
  }

  fill(rule: CanvasFillRule | Path2D = 'nonzero'): void {
    const path = this.snapshot();
    const paint = this.paint(this.fillStyle);
    if (!path.length || paint.alpha <= 0) return;
    this.shapes.push({ kind: 'path', path, fill: { ...paint, evenOdd: rule === 'evenodd' }, layer: this.layer, clips: this.clips });
  }

  stroke(): void {
    const path = this.snapshot();
    const paint = this.paint(this.strokeStyle);
    if (!path.length || paint.alpha <= 0) return;
    const unit = this.unit();
    const dash = this.dash.map((part) => part * unit);
    this.shapes.push({
      kind: 'path', path, layer: this.layer, clips: this.clips,
      stroke: { ...paint, width: this.lineWidth * unit, dash: dash.length % 2 ? [...dash, ...dash] : dash, cap: this.lineCap, join: this.lineJoin },
    });
  }

  clip(rule: CanvasFillRule | Path2D = 'nonzero'): void {
    this.clips = [...this.clips, { path: this.snapshot(), evenOdd: rule === 'evenodd' }];
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    const { path } = this;
    this.path = [];
    this.rect(x, y, width, height);
    this.fill();
    this.path = path;
  }

  strokeRect(x: number, y: number, width: number, height: number): void {
    const { path } = this;
    this.path = [];
    this.rect(x, y, width, height);
    this.stroke();
    this.path = path;
  }

  measureText(text: string): Pick<TextMetrics, 'width'> {
    return { width: widthOf(text, this.font) };
  }

  fillText(text: string, x: number, y: number): void {
    const paint = this.paint(this.fillStyle);
    if (!text.trim() || paint.alpha <= 0) return;
    const { size, weight, family } = fontOf(this.font);
    const [a, b, c, d] = this.matrix;
    // Text in a mirrored symbol is written the right way around.
    const mirrored = a * d - b * c < 0;
    const align = this.textAlign === 'center' ? 'center' : this.textAlign === 'right' || this.textAlign === 'end' ? 'right' : 'left';
    this.shapes.push({
      kind: 'text',
      text,
      at: this.apply(x, y + (BASELINE[this.textBaseline] ?? 0) * size),
      angle: mirrored ? Math.atan2(-b, -a) : Math.atan2(b, a),
      size: size * this.unit(),
      bold: weight >= 600,
      weight,
      family,
      align: mirrored && align !== 'center' ? (align === 'left' ? 'right' : 'left') : align,
      paint,
      layer: this.layer,
      clips: this.clips,
    });
  }

  drawImage(image: HTMLCanvasElement, x: number, y: number, width: number, height: number): void {
    const from = this.apply(x, y);
    const to = this.apply(x + width, y + height);
    this.shapes.push({ kind: 'image', image, x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y, layer: this.layer, clips: this.clips });
  }
}

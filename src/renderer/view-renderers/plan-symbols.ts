import type { Door, Shape, Stair, Window } from '@/types/elements';
import type { Rect } from '@/types/geometry';

/**
 * Plan symbols drawn around the origin, in meters. Doors and windows run along
 * the x axis with the wall centered on it; stairs start at their corner.
 */

export type DoorSymbol = Pick<Door, 'width' | 'swing' | 'flipSide' | 'hinge' | 'openAngle' | 'doorStyle'>;
export type WindowSymbol = Pick<Window, 'width' | 'windowStyle'>;
export type StairSymbol = Pick<Stair, 'width' | 'length' | 'treads' | 'stairStyle' | 'direction' | 'landingDepth' | 'flipH' | 'flipV'>;
export type ShapeSymbol = Pick<Shape, 'width' | 'height' | 'shapeKind' | 'filled' | 'fillColor' | 'strokeColor' | 'strokeWidth'>;

type Segment = [number, number, number, number];

function lines(ctx: CanvasRenderingContext2D, segments: Segment[]): void {
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of segments) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

function polyline(ctx: CanvasRenderingContext2D, points: Array<[number, number]>): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

function arrowUp(ctx: CanvasRenderingContext2D, x: number, from: number, to: number, size: number, reversed: boolean): void {
  const tip = reversed ? from : to;
  const back = (reversed ? -1 : 1) * Math.sign(from - to) * size * 1.2;
  lines(ctx, [[x, from, x, to]]);
  polyline(ctx, [[x - size, tip + back], [x, tip], [x + size, tip + back]]);
}

/** Line weights never drop below what a screen or printer can show. */
function weights(pixel: number) {
  return {
    thin: Math.max(0.012, pixel * 0.8),
    medium: Math.max(0.02, pixel * 1.1),
    bold: Math.max(0.03, pixel * 1.6),
  };
}

/** Floor a door needs to open, in the same frame as its symbol. */
export function doorSweep(door: DoorSymbol, thickness: number): Rect {
  const half = door.width / 2;
  const style = door.doorStyle ?? 'single';
  if (style === 'revolving') return { x: -half, y: -half, width: door.width, height: door.width };
  const reach = style === 'single' ? door.width : style === 'double' ? half : thickness / 2;
  return { x: -half, y: sideOf(door) > 0 ? 0 : -reach, width: door.width, height: reach };
}

/** Which way a door opens: 1 is to the right of its wall's direction on screen. */
const sideOf = (door: DoorSymbol) => (door.swing === 'left' ? -1 : 1) * (door.flipSide ? -1 : 1);

export function drawDoor(ctx: CanvasRenderingContext2D, door: DoorSymbol, thickness: number, color: string, pixel: number): void {
  const { thin, medium, bold } = weights(pixel);
  const half = door.width / 2;
  const jamb = thickness / 2;
  const side = sideOf(door);
  const open = ((door.openAngle ?? 90) * Math.PI) / 180;

  ctx.strokeStyle = color;
  ctx.lineWidth = medium;
  lines(ctx, [[-half, -jamb, -half, jamb], [half, -jamb, half, jamb]]);

  // A leaf hinged at `x` that closes toward the middle of the opening.
  const leaf = (x: number, width: number) => {
    const closed = x < 0 ? 0 : Math.PI;
    const sweep = side * (x < 0 ? 1 : -1) * open;
    ctx.lineWidth = bold;
    lines(ctx, [[x, 0, x + Math.cos(closed + sweep) * width, Math.sin(closed + sweep) * width]]);
    ctx.lineWidth = thin;
    ctx.beginPath();
    ctx.arc(x, 0, width, closed, closed + sweep, sweep < 0);
    ctx.stroke();
  };

  switch (door.doorStyle ?? 'single') {
    case 'single':
      leaf(door.hinge === 'end' ? half : -half, door.width);
      break;
    case 'double':
      leaf(-half, half);
      leaf(half, half);
      break;
    case 'sliding': {
      const gap = jamb * 0.3;
      const x = door.width * 0.3;
      lines(ctx, [[-half, gap, half, gap], [-half, -gap, 0, -gap]]);
      polyline(ctx, [[x / 2, gap - 0.03], [x, gap], [x / 2, gap + 0.03]]);
      break;
    }
    case 'pocket':
      lines(ctx, [[0, 0, half, 0]]);
      ctx.setLineDash([0.04, 0.03]);
      lines(ctx, [[-half, 0, 0, 0]]);
      ctx.lineWidth = thin;
      lines(ctx, [[-half, -jamb / 2, 0, -jamb / 2], [-half, jamb / 2, 0, jamb / 2]]);
      ctx.setLineDash([]);
      break;
    case 'folding':
      polyline(ctx, [0, 1, 2, 3, 4].map((i) => [-half + (door.width / 4) * i, i % 2 ? side * 0.08 : 0]));
      break;
    case 'revolving': {
      ctx.beginPath();
      ctx.arc(0, 0, half, 0, Math.PI * 2);
      ctx.stroke();
      const reach = half * Math.SQRT1_2;
      lines(ctx, [[-reach, -reach, reach, reach], [-reach, reach, reach, -reach]]);
      break;
    }
  }
}

export function drawWindow(ctx: CanvasRenderingContext2D, win: WindowSymbol, thickness: number, color: string, pixel: number): void {
  const half = win.width / 2;
  const jamb = thickness / 2;
  const frame = jamb * 0.6;
  const medium = Math.max(0.015, pixel);
  const thin = Math.max(0.01, pixel * 0.7);

  ctx.strokeStyle = color;
  ctx.lineWidth = medium;
  lines(ctx, [
    [-half, -jamb, -half, jamb], [half, -jamb, half, jamb],
    [-half, -frame, half, -frame], [-half, frame, half, frame],
  ]);

  const cross = (from: number, to: number) => {
    ctx.lineWidth = thin;
    lines(ctx, [[from, -frame, to, frame], [from, frame, to, -frame]]);
    ctx.lineWidth = medium;
  };

  switch (win.windowStyle ?? 'single') {
    case 'double':
      lines(ctx, [[0, -frame, 0, frame]]);
      cross(-half, 0);
      cross(0, half);
      break;
    case 'sliding': {
      const pane = jamb * 0.3;
      const x = win.width * 0.35;
      lines(ctx, [[-half, -pane, win.width * 0.1, -pane], [-win.width * 0.1, pane, half, pane]]);
      polyline(ctx, [[x - 0.1, pane - 0.025], [x, pane], [x - 0.1, pane + 0.025]]);
      break;
    }
    case 'fixed':
      lines(ctx, [[-half, 0, half, 0]]);
      break;
    case 'casement':
      cross(-half, half);
      polyline(ctx, [[-half, -frame], [0, -frame - jamb * 0.8], [half, -frame]]);
      break;
    case 'awning':
      cross(-half, half);
      polyline(ctx, [[-half, frame], [0, frame + jamb * 0.8], [half, frame]]);
      break;
    default:
      cross(-half, half);
  }
}

function treadLines(x1: number, x2: number, from: number, length: number, count: number): Segment[] {
  return Array.from({ length: Math.max(0, count - 1) }, (_, i) => {
    const y = from + (length * (i + 1)) / count;
    return [x1, y, x2, y];
  });
}

export function drawStair(ctx: CanvasRenderingContext2D, stair: StairSymbol, color: string, pixel: number): void {
  const { width: w, length: l, treads } = stair;
  const down = stair.direction === 'down';
  const thin = Math.max(0.012, pixel * 0.8);
  const bold = Math.max(0.025, pixel * 1.3);
  const arrow = Math.min(w * 0.1, 0.1);

  ctx.save();
  if (stair.flipH || stair.flipV) {
    ctx.translate(stair.flipH ? w : 0, stair.flipV ? l : 0);
    ctx.scale(stair.flipH ? -1 : 1, stair.flipV ? -1 : 1);
  }
  ctx.strokeStyle = color;

  switch (stair.stairStyle ?? 'straight') {
    case 'straight':
      ctx.lineWidth = bold;
      ctx.strokeRect(0, 0, w, l);
      ctx.lineWidth = thin;
      lines(ctx, [...treadLines(0, w, 0, l, treads), [0, l * 0.55, w, l * 0.45]]);
      arrowUp(ctx, w / 2, l * 0.85, l * 0.1, arrow, down);
      break;
    case 'l-shaped': {
      const landing = stair.landingDepth;
      const run = l - landing;
      const first = Math.max(1, Math.floor(treads / 2));
      ctx.lineWidth = bold;
      ctx.strokeRect(0, 0, w, run);
      ctx.strokeRect(0, run, w + landing, landing);
      ctx.strokeRect(w, 0, landing, w);
      ctx.lineWidth = thin;
      lines(ctx, [...treadLines(0, w, 0, run, first), ...treadLines(w, w + landing, 0, w, treads - first)]);
      arrowUp(ctx, w / 2, run - 0.05, 0.1, arrow, down);
      break;
    }
    case 'u-shaped': {
      const landing = stair.landingDepth;
      const run = l - landing;
      const middle = w / 2;
      const first = Math.max(1, Math.floor(treads / 2));
      ctx.lineWidth = bold;
      ctx.strokeRect(0, 0, middle, run);
      ctx.strokeRect(middle, 0, middle, run);
      ctx.strokeRect(0, run, w, landing);
      ctx.lineWidth = thin;
      lines(ctx, [...treadLines(0, middle, 0, run, first), ...treadLines(middle, w, 0, run, Math.max(1, treads - first))]);
      arrowUp(ctx, middle / 2, run - 0.05, 0.1, arrow, down);
      break;
    }
    case 'spiral': {
      const outer = Math.min(w, l) / 2;
      const inner = outer * 0.2;
      ctx.lineWidth = bold;
      ctx.beginPath();
      ctx.arc(w / 2, l / 2, outer, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(w / 2, l / 2, inner, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = thin;
      lines(ctx, radial(w / 2, l / 2, inner, outer, 0, Math.PI * 2, treads, false));
      break;
    }
    case 'winder': {
      const run = l * 0.7;
      ctx.lineWidth = bold;
      ctx.strokeRect(0, 0, w, run);
      ctx.strokeRect(0, run, w, l - run);
      ctx.lineWidth = thin;
      lines(ctx, [...treadLines(0, w, 0, run, Math.max(2, treads - 3)), [0, run, w / 3, l], [0, run, (w * 2) / 3, l]]);
      arrowUp(ctx, w / 2, run - 0.05, 0.1, arrow, down);
      break;
    }
    case 'curved': {
      const outer = Math.min(w, l / 2);
      const inner = outer * 0.4;
      ctx.lineWidth = bold;
      for (const radius of [outer, inner]) {
        ctx.beginPath();
        ctx.arc(w, l / 2, radius, Math.PI / 2, Math.PI * 1.5);
        ctx.stroke();
      }
      ctx.lineWidth = thin;
      lines(ctx, radial(w, l / 2, inner, outer, Math.PI / 2, Math.PI, treads, true));
      break;
    }
  }
  ctx.restore();
}

function radial(
  cx: number, cy: number, inner: number, outer: number, start: number, sweep: number, count: number, closed: boolean,
): Segment[] {
  return Array.from({ length: closed ? count + 1 : count }, (_, i) => {
    const angle = start + (sweep * i) / count;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    return [cx + x * inner, cy + y * inner, cx + x * outer, cy + y * outer];
  });
}

export function traceShape(ctx: CanvasRenderingContext2D, shape: Pick<Shape, 'width' | 'height' | 'shapeKind'>): void {
  const x = shape.width / 2;
  const y = shape.height / 2;
  ctx.beginPath();
  if (shape.shapeKind === 'circle') {
    ctx.ellipse(0, 0, x, y, 0, 0, Math.PI * 2);
  } else if (shape.shapeKind === 'triangle') {
    ctx.moveTo(0, -y);
    ctx.lineTo(x, y);
    ctx.lineTo(-x, y);
    ctx.closePath();
  } else {
    ctx.rect(-x, -y, shape.width, shape.height);
  }
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: ShapeSymbol, pixel: number): void {
  traceShape(ctx, shape);
  if (shape.filled) {
    ctx.fillStyle = shape.fillColor;
    ctx.fill();
  }
  if (shape.strokeWidth <= 0) return;
  ctx.strokeStyle = shape.strokeColor;
  ctx.lineWidth = Math.max(shape.strokeWidth, pixel * 0.8);
  ctx.stroke();
}

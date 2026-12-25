import { stampRegistry } from '@/library/index.ts';
import { roomPatternFns, wallPatternFns } from '@/renderer/layers/pattern-library.ts';
import { inWallFrame, rememberOutlines } from '@/engine/geometry/wall-outline.ts';
import type { WallStyleGroup } from '@/engine/geometry/wall-outline.ts';
import { labelSpot, rectsOverlap } from '@/engine/geometry/label-spot.ts';
import { segmentLength } from '@/engine/math/line.ts';
import { boxCorners, dimensionLine, getElementBox } from '@/engine/geometry/element-geometry.ts';
import { polygonBounds } from '@/engine/math/polygon.ts';
import { formatAreaInUnit, formatDimension } from '@/utils/units.ts';
import type { DisplayUnit } from '@/utils/units.ts';
import type { Point, Rect } from '@/types/geometry.ts';
import type {
  AnyElement,
  ArchLine,
  ArchLineStyle,
  DimensionLine,
  Door,
  FurnitureItem,
  Room,
  Shape,
  Stair,
  TextLabel,
  Wall,
  Window,
} from '@/types/elements.ts';
import { doorSweep, drawDoor, drawShape, drawStair, drawWindow } from './plan-symbols.ts';

export interface PlanRenderData {
  walls: Wall[];
  doors: Door[];
  windows: Window[];
  rooms: Room[];
  archLines: ArchLine[];
  furniture: FurnitureItem[];
  texts: TextLabel[];
  dimensions: DimensionLine[];
  stairs: Stair[];
  shapes: Shape[];
}

export interface PlanRenderOptions {
  displayUnit: DisplayUnit;
  /** Output units (pixels) per meter. */
  pixelsPerMeter: number;
  showDimensions: boolean;
  /** Output units per screen pixel, for text and marks that keep a readable size. @default 1 */
  uiScale?: number;
  /** Leave out dimension texts that would land on another one, until zooming in makes room. */
  thinDimensions?: boolean;
  /** Hears the kind of element about to be drawn, so exports can group shapes. */
  onLayer?: (type: AnyElement['type']) => void;
}

const INK = '#1f1d1b';
const WINDOW_BLUE = '#2f7fb8';
const DIMENSION_INK = '#5b554f';
export const LABEL_FONT = '"DM Sans", "Segoe UI", Arial, sans-serif';

export function getArchLineDash(style: ArchLineStyle): { dash: number[]; lineWidth: number; color: string } {
  switch (style) {
    case 'colindancia':
      return { dash: [0.1, 0.05], lineWidth: 0.03, color: '#b05030' };
    case 'limite-lote':
      return { dash: [0.12, 0.04, 0.02, 0.04, 0.02, 0.04], lineWidth: 0.025, color: '#d04040' };
    case 'eje':
      return { dash: [0.08, 0.03, 0.02, 0.03], lineWidth: 0.008, color: '#2f8a3a' };
    case 'setback':
      return { dash: [0.05, 0.05], lineWidth: 0.015, color: '#4f70b8' };
    case 'center':
      return { dash: [0.1, 0.03, 0.02, 0.03], lineWidth: 0.008, color: '#2f8a3a' };
    default:
      return { dash: [0.1, 0.05], lineWidth: 0.02, color: '#888' };
  }
}

/** Sort a floor's elements into the lists the renderer draws, bottom to top. */
export function toRenderData(elements: Iterable<AnyElement>): PlanRenderData {
  const data: PlanRenderData = {
    walls: [], doors: [], windows: [], rooms: [], archLines: [], furniture: [], texts: [], dimensions: [], stairs: [], shapes: [],
  };
  for (const el of elements) {
    switch (el.type) {
      case 'wall': data.walls.push(el); break;
      case 'door': data.doors.push(el); break;
      case 'window': data.windows.push(el); break;
      case 'room': data.rooms.push(el); break;
      case 'archline': data.archLines.push(el); break;
      case 'furniture': data.furniture.push(el); break;
      case 'text': data.texts.push(el); break;
      case 'dimension': data.dimensions.push(el); break;
      case 'stair': data.stairs.push(el); break;
      case 'shape': data.shapes.push(el); break;
    }
  }
  return data;
}

// ---------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------

const wallOutlines = rememberOutlines();
const outlinesBelow = rememberOutlines();

function traceGroup(ctx: CanvasRenderingContext2D, group: WallStyleGroup): void {
  ctx.beginPath();
  for (const polygon of group.shape) {
    for (const ring of polygon) {
      ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    }
  }
}

/** The floor below, in gray and without furniture, as a guide for the one being drawn. */
export function renderFloorBelow(ctx: CanvasRenderingContext2D, data: PlanRenderData, pixelsPerMeter: number): void {
  ctx.save();
  ctx.lineWidth = 1 / pixelsPerMeter;
  ctx.fillStyle = 'rgba(107,97,84,0.13)';
  ctx.strokeStyle = 'rgba(107,97,84,0.45)';
  for (const group of outlinesBelow(data.walls, [...data.doors, ...data.windows])) {
    traceGroup(ctx, group);
    ctx.fill('evenodd');
    ctx.stroke();
  }
  ctx.globalAlpha = 0.35;
  for (const stair of data.stairs) drawStair(ctx, stair, 'rgb(107,97,84)', 1 / pixelsPerMeter);
  ctx.restore();
}

function groupBounds(group: WallStyleGroup): Rect {
  return polygonBounds(group.shape.flatMap(([outer]) => outer.map(([x, y]) => ({ x, y }))));
}

function drawWalls(ctx: CanvasRenderingContext2D, walls: Wall[], openings: Array<Door | Window>, pixel: number): void {
  for (const group of wallOutlines(walls, openings)) {
    if (!group.shape.length) continue;
    ctx.fillStyle = group.fillColor;
    traceGroup(ctx, group);
    ctx.fill('evenodd');

    const pattern = group.fillPattern === 'solid' ? undefined : wallPatternFns[group.fillPattern];
    if (pattern) {
      const { x, y, width, height } = groupBounds(group);
      ctx.save();
      traceGroup(ctx, group);
      ctx.clip('evenodd');
      pattern(ctx, x, y, x + width, y + height, pixel);
      ctx.restore();
    }

    ctx.strokeStyle = group.color;
    ctx.lineWidth = Math.max(0.018, pixel * 1.4);
    ctx.lineJoin = 'miter';
    traceGroup(ctx, group);
    ctx.stroke();
  }
}

/** Run a drawing in an opening's own frame: x along the wall, origin at its center. */
export function inOpeningFrame(
  ctx: CanvasRenderingContext2D, wall: Pick<Wall, 'start' | 'end'>, position: number, draw: () => void,
): void {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  ctx.save();
  ctx.translate(wall.start.x + dx * position, wall.start.y + dy * position);
  ctx.rotate(Math.atan2(dy, dx));
  draw();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------

function tracePolygon(ctx: CanvasRenderingContext2D, points: Point[]): void {
  ctx.beginPath();
  points.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
  ctx.closePath();
}

function drawRoomFill(ctx: CanvasRenderingContext2D, room: Room, pixel: number): void {
  ctx.fillStyle = room.color;
  tracePolygon(ctx, room.polygon);
  ctx.fill();
  const pattern = room.fillPattern && room.fillPattern !== 'solid' ? roomPatternFns[room.fillPattern] : undefined;
  if (!pattern) return;
  const { x, y, width, height } = polygonBounds(room.polygon);
  ctx.save();
  tracePolygon(ctx, room.polygon);
  ctx.clip();
  pattern(ctx, x, y, x + width, y + height, pixel);
  ctx.restore();
}

/** Room names keep a readable size on screen, stay off the furniture and disappear when they cannot fit. */
function drawRoomLabel(
  ctx: CanvasRenderingContext2D, room: Room, unit: DisplayUnit, ppm: number, uiScale: number, obstacles: Rect[],
): void {
  const px = ppm / uiScale;
  const bounds = polygonBounds(room.polygon);
  const available = bounds.width * px - 12;
  const nameSize = Math.min(20, Math.max(11, px * 0.17));
  const areaSize = Math.max(10, nameSize * 0.78);
  if (available < 24 || bounds.height * px < nameSize + 6) return;

  const area = formatAreaInUnit(room.area, unit);
  const nameFont = `600 ${nameSize}px ${LABEL_FONT}`;
  const areaFont = `${areaSize}px ${LABEL_FONT}`;
  const widthOf = (text: string, font: string) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  const nameWidth = room.label ? widthOf(room.label, nameFont) : 0;
  const areaWidth = widthOf(area, areaFont);
  const showName = nameWidth > 0 && nameWidth <= available;
  const showArea = areaWidth <= available && bounds.height * px > nameSize + areaSize + 14;
  if (!showName && !showArea) return;

  const size = {
    width: ((Math.max(showName ? nameWidth : 0, showArea ? areaWidth : 0) + 6) * uiScale) / ppm,
    height: (((showName ? nameSize : 0) + (showArea ? areaSize : 0) + 4) * uiScale) / ppm,
  };
  const center = labelSpot(room.polygon, size, obstacles);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.scale(uiScale / ppm, uiScale / ppm);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (showName) {
    ctx.font = nameFont;
    ctx.fillStyle = '#3d3833';
    ctx.fillText(room.label, 0, showArea ? -areaSize * 0.65 : 0);
  }
  if (showArea) {
    ctx.font = areaFont;
    ctx.fillStyle = '#6b6560';
    ctx.fillText(area, 0, showName ? nameSize * 0.65 : 0);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Annotations
// ---------------------------------------------------------------------------

/** Reserve the space of a dimension text, or return false when another one is there. */
function claimText(taken: Rect[], middle: Point, angle: number, textWidth: number, pixel: number): boolean {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const height = 12;
  const width = (Math.abs(textWidth * cos) + Math.abs(height * sin)) * pixel;
  const tall = (Math.abs(textWidth * sin) + Math.abs(height * cos)) * pixel;
  // The text stands on the line, so its center is a little above it.
  const lift = (3 + height / 2) * pixel;
  const box = { x: middle.x + sin * lift - width / 2, y: middle.y - cos * lift - tall / 2, width, height: tall };
  if (taken.some((other) => rectsOverlap(box, other))) return false;
  taken.push(box);
  return true;
}

export function drawDimension(
  ctx: CanvasRenderingContext2D,
  dim: Pick<DimensionLine, 'start' | 'end' | 'offset'>,
  unit: DisplayUnit,
  ppm: number,
  uiScale = 1,
  color = DIMENSION_INK,
  /** Texts already on the drawing; one that would cover them is left out. */
  taken?: Rect[],
): void {
  const dx = dim.end.x - dim.start.x;
  const dy = dim.end.y - dim.start.y;
  const length = Math.hypot(dx, dy);
  if (length < 0.001) return;

  const { start, end } = dimensionLine({ ...dim } as DimensionLine);
  const pixel = uiScale / ppm;
  const side = Math.sign(dim.offset) || 1;
  const nx = (-dy / length) * side;
  const ny = (dx / length) * side;
  const gap = Math.min(4 * pixel, Math.abs(dim.offset) * 0.3);
  const overshoot = 4 * pixel;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = pixel;
  ctx.setLineDash([]);
  ctx.beginPath();
  if (Math.abs(dim.offset) > 1e-6) {
    for (const [from, to] of [[dim.start, start], [dim.end, end]]) {
      ctx.moveTo(from.x + nx * gap, from.y + ny * gap);
      ctx.lineTo(to.x + nx * overshoot, to.y + ny * overshoot);
    }
  }
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();

  // Architectural slash ticks.
  const tx = ((dx / length - -dy / length) / Math.SQRT2) * 5 * pixel;
  const ty = ((dy / length - dx / length) / Math.SQRT2) * 5 * pixel;
  ctx.lineWidth = 1.8 * pixel;
  ctx.beginPath();
  for (const point of [start, end]) {
    ctx.moveTo(point.x - tx, point.y - ty);
    ctx.lineTo(point.x + tx, point.y + ty);
  }
  ctx.stroke();

  // Drafting convention: notes read from the bottom or from the right of the sheet.
  let angle = Math.atan2(dy, dx);
  if (angle >= Math.PI / 2 - 1e-6 || angle < -Math.PI / 2 - 1e-6) angle += Math.PI;
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const text = formatDimension(length, unit);
  ctx.translate(middle.x, middle.y);
  ctx.rotate(angle);
  ctx.scale(pixel, pixel);
  ctx.fillStyle = color === DIMENSION_INK ? '#2c2c2c' : color;
  ctx.font = `500 11.5px ${LABEL_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  if (!taken || claimText(taken, middle, angle, ctx.measureText(text).width, pixel)) ctx.fillText(text, 0, -3);
  ctx.restore();
}

export function drawFurniture(
  ctx: CanvasRenderingContext2D,
  item: Pick<FurnitureItem, 'stampId' | 'position' | 'rotation' | 'scale' | 'width' | 'depth' | 'color' | 'flipped'>,
): void {
  ctx.save();
  ctx.translate(item.position.x, item.position.y);
  ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.scale(item.flipped ? -item.scale : item.scale, item.scale);
  ctx.translate(-item.width / 2, -item.depth / 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const stamp = stampRegistry.get(item.stampId);
  if (stamp) {
    if (item.color) {
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
    }
    stamp.draw(ctx, item.width, item.depth);
  } else {
    // The symbol is missing from this version of the library: mark its footprint.
    ctx.strokeStyle = '#8a8480';
    ctx.lineWidth = 0.012;
    ctx.strokeRect(0, 0, item.width, item.depth);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(item.width, item.depth);
    ctx.moveTo(item.width, 0);
    ctx.lineTo(0, item.depth);
    ctx.stroke();
  }
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, label: TextLabel): void {
  const size = label.fontSize * 0.01;
  ctx.save();
  ctx.translate(label.position.x, label.position.y);
  ctx.rotate(((label.rotation ?? 0) * Math.PI) / 180);
  // Browsers round very small fonts, so set the text large and scale it down.
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = label.color;
  ctx.font = `100px ${label.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  label.text.split('\n').forEach((line, i) => ctx.fillText(line, 0, i * 125 + 12));
  ctx.restore();
}

function drawArchLine(ctx: CanvasRenderingContext2D, line: ArchLine, pixel: number): void {
  const style = getArchLineDash(line.lineStyle);
  ctx.save();
  ctx.strokeStyle = style.color;
  ctx.lineWidth = Math.max(line.lineWeight > 0 ? line.lineWeight * 0.01 : style.lineWidth, pixel);
  // Dashes grow with the view so the line type stays recognizable when zoomed out.
  const stretch = Math.max(1, (60 * pixel) / 1);
  ctx.setLineDash(style.dash.map((part) => part * stretch));
  ctx.beginPath();
  ctx.moveTo(line.start.x, line.start.y);
  ctx.lineTo(line.end.x, line.end.y);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

export function renderPlanScene(
  ctx: CanvasRenderingContext2D,
  data: PlanRenderData,
  options: PlanRenderOptions,
): void {
  const { displayUnit, pixelsPerMeter: ppm, showDimensions, uiScale = 1, onLayer } = options;
  const pixel = uiScale / ppm;
  const rooms = data.rooms.filter((room) => room.visible && room.polygon.length >= 3);
  const walls = data.walls.filter((wall) => wall.visible);
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  const onWall = <T extends Door | Window>(list: T[]) =>
    list.filter((item) => item.visible && wallById.has(item.wallId));
  const doors = onWall(data.doors);
  const windows = onWall(data.windows);

  onLayer?.('room');
  for (const room of rooms) drawRoomFill(ctx, room, pixel);
  onLayer?.('wall');
  drawWalls(ctx, walls, [...doors, ...windows], pixel);

  onLayer?.('door');
  for (const door of doors) {
    const wall = wallById.get(door.wallId)!;
    inOpeningFrame(ctx, wall, door.position, () => drawDoor(ctx, door, wall.thickness, INK, pixel));
  }
  onLayer?.('window');
  for (const win of windows) {
    const wall = wallById.get(win.wallId)!;
    inOpeningFrame(ctx, wall, win.position, () => drawWindow(ctx, win, wall.thickness, WINDOW_BLUE, pixel));
  }

  onLayer?.('archline');
  for (const line of data.archLines) if (line.visible) drawArchLine(ctx, line, pixel);
  onLayer?.('furniture');
  for (const item of data.furniture) if (item.visible) drawFurniture(ctx, item);
  onLayer?.('stair');
  for (const stair of data.stairs) {
    if (!stair.visible) continue;
    ctx.save();
    ctx.translate(stair.position.x, stair.position.y);
    ctx.rotate((stair.rotation * Math.PI) / 180);
    drawStair(ctx, stair, INK, pixel);
    ctx.restore();
  }
  onLayer?.('shape');
  for (const shape of data.shapes) {
    if (!shape.visible) continue;
    ctx.save();
    ctx.translate(shape.position.x, shape.position.y);
    ctx.rotate((shape.rotation * Math.PI) / 180);
    drawShape(ctx, shape, pixel);
    ctx.restore();
  }

  onLayer?.('room');
  const obstacles = [...data.furniture, ...data.stairs, ...data.shapes, ...data.texts].flatMap((item) => {
    const box = item.visible ? getElementBox(item) : null;
    return box ? [polygonBounds(boxCorners(box))] : [];
  });
  for (const door of doors) {
    const wall = wallById.get(door.wallId)!;
    const { x, y, width, height } = doorSweep(door, wall.thickness);
    const corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
    obstacles.push(polygonBounds(corners.map(([along, across]) => inWallFrame(wall, door.position, { x: along, y: across }))));
  }
  for (const room of rooms) drawRoomLabel(ctx, room, displayUnit, ppm, uiScale, obstacles);
  onLayer?.('text');
  for (const label of data.texts) if (label.visible) drawText(ctx, label);
  if (showDimensions) {
    onLayer?.('dimension');
    const taken: Rect[] | undefined = options.thinDimensions ? [] : undefined;
    const visible = data.dimensions.filter((dim) => dim.visible);
    // Overall lengths matter most when there is no room for every text.
    if (taken) visible.sort((a, b) => segmentLength(b) - segmentLength(a));
    for (const dim of visible) drawDimension(ctx, dim, displayUnit, ppm, uiScale, DIMENSION_INK, taken);
  }
}

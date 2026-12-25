import type { FacadeDirection } from '@/types/project';
import { t } from '@/utils/i18n';

const DEGREES_FROM_NORTH: Record<FacadeDirection, number> = { north: 0, east: 90, south: 180, west: 270 };
const DIRECTIONS = Object.keys(DEGREES_FROM_NORTH) as FacadeDirection[];
const FONT = '"DM Sans", system-ui, sans-serif';
const FRONT_COLOR = '#b85c38';

/** Size of the compass at scale 1, in pixels. */
const WIDTH = 92;
const HEIGHT = 92;

function polar(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const angle = (degrees * Math.PI) / 180;
  return { x: cx + Math.sin(angle) * radius, y: cy - Math.cos(angle) * radius };
}

/** Compass with north and the side the front faces, centered on a point. */
export function drawCompass(
  ctx: CanvasRenderingContext2D, x: number, y: number, frontDirection: FacadeDirection, northAngle: number, scale = 1,
): void {
  const radius = 21;
  const cy = -9;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';

  ctx.strokeStyle = 'rgba(44,44,44,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // North needle: solid half toward north, outlined half toward south.
  const tip = polar(0, cy, radius - 3, northAngle);
  const tail = polar(0, cy, radius - 3, northAngle + 180);
  const left = polar(0, cy, 4.5, northAngle - 90);
  const right = polar(0, cy, 4.5, northAngle + 90);
  ctx.fillStyle = ctx.strokeStyle = '#2c2c2c';
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);
  ctx.lineTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.closePath();
  ctx.stroke();

  // The front is a mark on the rim, so it stays visible when it matches north.
  const front = northAngle + DEGREES_FROM_NORTH[frontDirection];
  const rimTip = polar(0, cy, radius - 5, front);
  const rimA = polar(0, cy, radius + 3, front - 13);
  const rimB = polar(0, cy, radius + 3, front + 13);
  ctx.fillStyle = FRONT_COLOR;
  ctx.beginPath();
  ctx.moveTo(rimTip.x, rimTip.y);
  ctx.lineTo(rimA.x, rimA.y);
  ctx.lineTo(rimB.x, rimB.y);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const direction of DIRECTIONS) {
    const at = polar(0, cy, radius + 10, northAngle + DEGREES_FROM_NORTH[direction]);
    ctx.font = `${direction === 'north' ? 700 : 500} 10px ${FONT}`;
    ctx.fillStyle = direction === frontDirection ? FRONT_COLOR : '#4a4541';
    ctx.fillText(t(`compass.${direction}`), at.x, at.y);
  }
  ctx.font = `600 10px ${FONT}`;
  ctx.fillStyle = FRONT_COLOR;
  ctx.fillText(`${t('compass.front')} ${t(`compass.${frontDirection}`)}`, 0, cy + radius + 24);
  ctx.restore();
}

/** Compass in the top right corner. `inset` leaves room for the rulers. */
export function drawPlanOrientationOverlay(
  ctx: CanvasRenderingContext2D, canvasWidth: number, frontDirection: FacadeDirection, northAngle: number, inset = 0,
): void {
  const x = Math.max(8, canvasWidth - WIDTH - 12);
  const y = inset + 12;
  ctx.save();
  ctx.fillStyle = 'rgba(250,248,244,0.9)';
  ctx.beginPath();
  ctx.roundRect(x, y, WIDTH, HEIGHT, 6);
  ctx.fill();
  ctx.restore();
  drawCompass(ctx, x + WIDTH / 2, y + HEIGHT / 2, frontDirection, northAngle);
}

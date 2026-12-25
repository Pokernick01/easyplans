import type { DisplayUnit } from '@/utils/units';

const METRIC = [0.01, 0.05, 0.1, 0.5, 1, 5, 10, 50, 100, 500];
const FOOT = 0.3048;
const IMPERIAL = [1 / 12, 0.25, 0.5, 1, 5, 10, 50, 100, 500].map((feet) => feet * FOOT);

/** Closest spacing between snap points, in screen pixels. Finer than the lines, so a whole house can be drawn to 10 cm. */
const MIN_SNAP_PIXELS = 4;
const MIN_MINOR_PIXELS = 9;
const MIN_MAJOR_PIXELS = 48;

export interface GridSteps {
  /** Distance between snap points, in meters. */
  snap: number;
  /** Spacing of the light grid lines. */
  minor: number;
  /** Spacing of the strong grid lines. */
  major: number;
}

export function isImperial(unit: DisplayUnit): boolean {
  return unit === 'ft' || unit === 'in' || unit === 'ft-in';
}

function firstAtLeast(steps: number[], minimum: number): number {
  return steps.find((step) => step >= minimum - 1e-9) ?? steps[steps.length - 1];
}

/** Grid spacing for a zoom level. `fixed` is a size chosen by the user, or 0 to follow the zoom. */
export function gridSteps(pixelsPerMeter: number, unit: DisplayUnit, fixed: number): GridSteps {
  const ladder = isImperial(unit) ? IMPERIAL : METRIC;
  const auto = firstAtLeast(ladder, MIN_SNAP_PIXELS / pixelsPerMeter);
  const base = fixed > 0 ? fixed : auto;

  // Drawn lines are multiples of the chosen size, thinned out until they are readable.
  let minor = fixed > 0 ? base : firstAtLeast(ladder, MIN_MINOR_PIXELS / pixelsPerMeter);
  while (minor * pixelsPerMeter < MIN_MINOR_PIXELS) minor *= minor === base ? 5 : 2;
  const major = fixed > 0
    ? minor * Math.max(5, Math.ceil(MIN_MAJOR_PIXELS / (minor * pixelsPerMeter)))
    : firstAtLeast(ladder, Math.max(minor * 4, MIN_MAJOR_PIXELS / pixelsPerMeter));
  return { snap: base, minor, major };
}

export function roundTo(value: number, step: number): number {
  return step > 0 ? Math.round(value / step) * step : value;
}

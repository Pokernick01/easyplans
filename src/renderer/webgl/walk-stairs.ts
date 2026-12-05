import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Point } from '@/types/geometry';
import type { Stair } from '@/types/elements';

export interface WalkPoint extends Point {
  elevation: number;
}

interface Tread {
  outline: Point[];
  elevation: number;
  rise: number;
}

export interface WalkStair {
  lower: PlanModel;
  upper: PlanModel;
  height: number;
  sourceIds: string[];
  path: WalkPoint[];
  outline: Point[];
  treads: Tread[];
}

function makeStair(stair: Stair, lower: PlanModel, upper: PlanModel): WalkStair {
  const { width: w, length: l, position, stairStyle: style } = stair;
  const height = lower.floor.height > 0 ? lower.floor.height : 3;
  const steps = Math.max(3, Math.min(80, Math.round(stair.treads || 12)));
  const halfSteps = Math.floor(steps / 2);
  const angle = (stair.rotation || 0) * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const land = Math.min(l * 0.55, Math.max(l * 0.16, stair.landingDepth || 1));
  const transform = ({ x, y }: Point) => {
    const u = stair.flipH ? w - x : x;
    const v = stair.flipV ? l - y : y;
    return { x: position.x + u * cos - v * sin, y: position.y + u * sin + v * cos };
  };
  const localPath: WalkPoint[] = [];
  const treads: Tread[] = [];
  const rect = (x: number, y: number, maxX: number, maxY: number) =>
    [{ x, y }, { x: maxX, y }, { x: maxX, y: maxY }, { x, y: maxY }];
  const point = (x: number, y: number, elevation: number) => ({ x, y, elevation });
  const tread = (outline: Point[], elevation: number, rise: number) =>
    treads.push({ outline: outline.map(transform), elevation, rise });

  function run(from: WalkPoint, to: WalkPoint, width: number, count: number) {
    const size = Math.hypot(to.x - from.x, to.y - from.y);
    const across = { x: (to.y - from.y) * width / (2 * size), y: (from.x - to.x) * width / (2 * size) };
    const at = (fraction: number) => point(
      from.x + (to.x - from.x) * fraction,
      from.y + (to.y - from.y) * fraction,
      from.elevation + (to.elevation - from.elevation) * fraction,
    );
    for (let i = 0; i < count; i++) {
      const a = at(i / count);
      const b = at((i + 1) / count);
      tread([
        { x: a.x + across.x, y: a.y + across.y },
        { x: b.x + across.x, y: b.y + across.y },
        { x: b.x - across.x, y: b.y - across.y },
        { x: a.x - across.x, y: a.y - across.y },
      ], b.elevation, b.elevation - a.elevation);
    }
    localPath.push(from, to);
  }

  let outline = rect(0, 0, w, l);
  if (style === 'u-shaped' || style === 'l-shaped') {
    const returns = style === 'u-shaped';
    const first = returns ? w / 4 : w / 2;
    const mid = l - land;
    const level = height * halfSteps / steps;
    run(point(first, 0, 0), point(first, mid, level), returns ? w / 2 : w, halfSteps);
    localPath.push(point(first, mid + land / 2, level));
    tread(rect(0, mid, w, l), level, 0.10);
    if (returns) {
      localPath.push(point(w * 0.75, mid + land / 2, level));
      run(point(w * 0.75, mid, level), point(w * 0.75, 0, height), w / 2, steps - halfSteps);
    } else {
      run(point(w, mid + land / 2, level), point(w + land, mid + land / 2, height), land, steps - halfSteps);
      outline = [...rect(0, 0, w, mid).slice(0, 3), { x: w + land, y: mid },
        { x: w + land, y: l }, { x: 0, y: l }];
    }
  } else if (style === 'spiral' || style === 'curved') {
    const spiral = style === 'spiral';
    const cx = spiral ? w / 2 : w;
    const cy = l / 2;
    const outer = Math.min(w / (spiral ? 2 : 1), l / 2);
    const inner = outer * (spiral ? 0.2 : 0.4);
    const start = spiral ? -Math.PI / 2 : Math.PI / 2;
    const arc = Math.PI * (spiral ? 1.5 : 1);
    const radial = (fraction: number, radius: number, elevation = 0) =>
      point(cx + Math.cos(start + arc * fraction) * radius, cy + Math.sin(start + arc * fraction) * radius, elevation);
    for (let i = 0; i <= steps; i++) {
      const fraction = i / steps;
      localPath.push(radial(fraction, (inner + outer) / 2, height * fraction));
      if (i === steps) break;
      const next = (i + 1) / steps;
      tread([radial(fraction, inner), radial(fraction, outer), radial(next, outer), radial(next, inner)], height * next, 0.08);
    }
  } else if (style === 'winder') {
    const straight = l * 0.7;
    const turnSteps = Math.min(3, steps - 1);
    const level = height * (steps - turnSteps) / steps;
    run(point(w / 2, 0, 0), point(w / 2, straight, level), w, steps - turnSteps);
    const turn = l - straight;
    const radial = (fraction: number, radius: number, elevation = 0) =>
      point(w - Math.cos(fraction * Math.PI / 2) * radius * w, straight + Math.sin(fraction * Math.PI / 2) * radius * turn, elevation);
    for (let i = 0; i <= turnSteps; i++) {
      const fraction = i / turnSteps;
      localPath.push(radial(fraction, 0.5, level + (height - level) * fraction));
      if (i === turnSteps) break;
      const next = (i + 1) / turnSteps;
      tread([radial(fraction, 0), radial(fraction, 1), radial(next, 1)], level + (height - level) * next, height / steps);
    }
  } else {
    run(point(w / 2, 0, 0), point(w / 2, l, height), w, steps);
  }

  const path = localPath.filter((p, i) => !i || Math.hypot(p.x - localPath[i - 1].x, p.y - localPath[i - 1].y) > 0.00001);
  const extend = (end: WalkPoint, next: WalkPoint) => {
    const dx = end.x - next.x;
    const dy = end.y - next.y;
    const distance = Math.hypot(dx, dy);
    const reach = style === 'spiral' || style === 'curved' ? Math.max(w, l) / 2 + 0.42 : 0.74;
    return point(end.x + dx / distance * reach, end.y + dy / distance * reach, end.elevation);
  };
  path.unshift(extend(path[0], path[1]));
  path.push(extend(path[path.length - 1], path[path.length - 2]));
  return {
    lower, upper, height, sourceIds: [stair.id], outline: outline.map(transform), treads,
    path: path.map((p) => ({ ...transform(p), elevation: p.elevation })),
  };
}

export function linkWalkStairs(lower: PlanModel, upper: PlanModel): WalkStair[] {
  const visible = (stair: Stair) => stair.visible && stair.width > 0.05 && stair.length > 0.05;
  const ascending = lower.stairs.filter((stair) => visible(stair) && stair.direction !== 'down');
  const descending = upper.stairs.filter((stair) => visible(stair) && stair.direction === 'down');
  const links = ascending.map((stair) => makeStair(stair, lower, upper));
  for (const stair of descending) {
    const paired = ascending.findIndex((source) =>
      Math.hypot(source.position.x - stair.position.x, source.position.y - stair.position.y) < 0.35);
    if (paired < 0) links.push(makeStair(stair, lower, upper));
    else links[paired].sourceIds.push(stair.id);
  }
  return links;
}

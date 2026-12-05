import { Euler, MathUtils, PerspectiveCamera } from 'three';
import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Point, Rect } from '@/types/geometry';
import { buildWalkNavigation, WALK_EYE_HEIGHT } from './walk-navigation';
import type { NavigationOptions } from './walk-navigation';
import type { WalkPoint } from './walk-stairs';

export type WalkDirection = 'forward' | 'back' | 'left' | 'right';

const WALK_SPEED = 1.85;
const MAX_TILT = Math.PI / 2 - 0.11;
const LOOK_RADIANS_PER_PIXEL = 0.0042;

export function makeWalkCamera(redraw: () => void) {
  const camera = new PerspectiveCamera(66, 1, 0.035, 5000);
  camera.rotation.order = 'YXZ';
  let navigation: ReturnType<typeof buildWalkNavigation> | null = null;
  let active = false;
  let origin: Point = { x: 0, y: 0 };
  let heading = 0;
  let elevation = 0;
  let climb: { path: WalkPoint[]; segment: number; distance: number; arrive: () => void } | null = null;
  let pitch = 0;
  let lastFrame: number | null = null;
  const inputs = new Map<string, WalkDirection>();

  function apply() {
    camera.position.set(origin.x, elevation + WALK_EYE_HEIGHT, origin.y);
    camera.rotation.copy(new Euler(pitch, -heading, 0, 'YXZ'));
    camera.updateMatrixWorld(true);
  }

  function reset(selected: string | null, frontAngle: number): boolean {
    const point = navigation?.start(selected);
    if (!point || !navigation) return false;
    origin = point;
    elevation = 0;
    const frontHeading = frontAngle * Math.PI / 180;
    heading = frontHeading;
    // Pick a view down the room when the default direction immediately faces a wall.
    let longest = 0;
    for (const offset of [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4]) {
      const candidate = frontHeading + offset;
      const end = navigation.move(point, { x: Math.sin(candidate) * 2.5, y: -Math.cos(candidate) * 2.5 });
      const distance = Math.hypot(end.x - point.x, end.y - point.y);
      if (distance > longest + 0.12) {
        longest = distance;
        heading = candidate;
      }
      if (longest >= 2.3) break;
    }
    pitch = -0.035;
    apply();
    return true;
  }

  function stop() {
    inputs.clear();
    lastFrame = null;
  }

  function advance(ahead: number, side: number, distance: number) {
    if (!active || !navigation || climb) return;
    const step = distance / Math.max(Math.hypot(ahead, side), 1);
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    origin = navigation.move(origin, {
      x: (ahead * sin + side * cos) * step,
      y: (-ahead * cos + side * sin) * step,
    });
    apply();
  }

  function tickClimb(dt: number) {
    if (!climb) return;
    climb.distance += dt * 1.5;
    while (climb.segment < climb.path.length - 1) {
      const a = climb.path[climb.segment];
      const b = climb.path[climb.segment + 1];
      const length = Math.hypot(b.x - a.x, b.y - a.y, b.elevation - a.elevation);
      if (climb.distance >= length) {
        climb.distance -= length;
        climb.segment++;
        continue;
      }
      const t = climb.distance / length;
      origin = { x: MathUtils.lerp(a.x, b.x, t), y: MathUtils.lerp(a.y, b.y, t) };
      elevation = MathUtils.lerp(a.elevation, b.elevation, t);
      const angle = Math.atan2(b.x - a.x, a.y - b.y);
      const turn = Math.atan2(Math.sin(angle - heading), Math.cos(angle - heading));
      heading += turn * (1 - Math.exp(-dt * 8));
      pitch = MathUtils.damp(pitch, -0.22, 7, dt);
      apply();
      return;
    }
    const { arrive, path } = climb;
    const [a, b] = path.slice(-2);
    const finalHeading = Math.atan2(b.x - a.x, a.y - b.y);
    heading = Number.isFinite(finalHeading) ? finalHeading : heading;
    pitch = -0.06;
    climb = null;
    stop();
    arrive();
  }

  return {
    camera,
    get origin() { return origin; },
    get climbing() { return climb !== null; },
    get navigation() { return navigation; },
    get active() { return active; },
    get moving() { return active && (climb !== null || inputs.size > 0); },
    updatePlan(plan: PlanModel, bounds: Rect, resetPosition: boolean, frontAngle: number,
      options?: NavigationOptions, arrival?: Point) {
      navigation = buildWalkNavigation(plan, bounds, options);
      if (arrival && navigation.allowed(arrival)) {
        origin = arrival;
        elevation = 0;
        apply();
        return;
      }
      if (active && (resetPosition || !navigation.allowed(origin))) {
        stop();
        reset(null, frontAngle);
      }
    },
    climb(path: WalkPoint[], arrive: () => void) {
      stop();
      climb = { path, segment: 0, distance: 0, arrive };
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) tickClimb(Infinity);
      else redraw();
    },
    cancelClimb() {
      if (!climb) return;
      origin = climb.path[0];
      elevation = 0;
      climb = null;
      stop();
      apply();
    },
    enter(selected: string | null, frontAngle: number) {
      active = reset(selected, frontAngle);
      redraw();
      return active;
    },
    exit() {
      active = false;
      climb = null;
      stop();
      redraw();
    },
    reset,
    stop,
    resize(aspect: number) {
      camera.aspect = aspect;
      // Preserve enough horizontal context in portrait to steer through a doorway.
      camera.fov = Math.max(66, Math.min(96, 2 * Math.atan(Math.tan(Math.PI / 7) / aspect) * 180 / Math.PI));
      camera.updateProjectionMatrix();
    },
    look(dx: number, dy: number) {
      if (!active || climb) return;
      heading += dx * LOOK_RADIANS_PER_PIXEL;
      pitch = Math.max(-MAX_TILT, Math.min(MAX_TILT, pitch - dy * LOOK_RADIANS_PER_PIXEL));
      apply();
      redraw();
    },
    setInput(key: string, direction: WalkDirection | null) {
      if (!active || climb) return;
      if (direction) inputs.set(key, direction);
      else inputs.delete(key);
      if (inputs.size === 0) lastFrame = null;
      else redraw();
    },
    step(direction: WalkDirection) {
      advance(Number(direction === 'forward') - Number(direction === 'back'),
        Number(direction === 'right') - Number(direction === 'left'), 0.16);
      redraw();
    },
    tick(time: number) {
      if (!active || (!climb && !inputs.size) || !navigation) return;
      const dt = lastFrame === null ? 1 / 60 : Math.max(0, Math.min(0.05, (time - lastFrame) / 1000));
      lastFrame = time;
      if (climb) return tickClimb(dt);
      const directions = new Set(inputs.values());
      advance(Number(directions.has('forward')) - Number(directions.has('back')),
        Number(directions.has('right')) - Number(directions.has('left')), WALK_SPEED * dt);
    },
  };
}

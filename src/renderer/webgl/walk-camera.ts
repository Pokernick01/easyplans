import { Euler, PerspectiveCamera } from 'three';
import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Point, Rect } from '@/types/geometry';
import { buildWalkNavigation, WALK_EYE_HEIGHT } from './walk-navigation';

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
  let pitch = 0;
  let lastFrame: number | null = null;
  const inputs = new Map<string, WalkDirection>();

  function apply() {
    camera.position.set(origin.x, WALK_EYE_HEIGHT, origin.y);
    camera.rotation.copy(new Euler(pitch, -heading, 0, 'YXZ'));
    camera.updateMatrixWorld(true);
  }

  function reset(selected: string | null, frontAngle: number): boolean {
    const point = navigation?.start(selected);
    if (!point || !navigation) return false;
    origin = point;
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
    if (!active || !navigation) return;
    const step = distance / Math.max(Math.hypot(ahead, side), 1);
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    origin = navigation.move(origin, {
      x: (ahead * sin + side * cos) * step,
      y: (-ahead * cos + side * sin) * step,
    });
    apply();
  }

  return {
    camera,
    get active() { return active; },
    get moving() { return active && inputs.size > 0; },
    updatePlan(plan: PlanModel, bounds: Rect, resetPosition: boolean, frontAngle: number) {
      navigation = buildWalkNavigation(plan, bounds);
      if (active && (resetPosition || !navigation.allowed(origin))) {
        stop();
        reset(null, frontAngle);
      }
    },
    enter(selected: string | null, frontAngle: number) {
      active = reset(selected, frontAngle);
      redraw();
      return active;
    },
    exit() {
      active = false;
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
      if (!active) return;
      heading += dx * LOOK_RADIANS_PER_PIXEL;
      pitch = Math.max(-MAX_TILT, Math.min(MAX_TILT, pitch - dy * LOOK_RADIANS_PER_PIXEL));
      apply();
      redraw();
    },
    setInput(key: string, direction: WalkDirection | null) {
      if (!active) return;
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
      if (!active || !inputs.size || !navigation) return;
      const dt = lastFrame === null ? 1 / 60 : Math.max(0, Math.min(0.05, (time - lastFrame) / 1000));
      lastFrame = time;
      const directions = new Set(inputs.values());
      advance(Number(directions.has('forward')) - Number(directions.has('back')),
        Number(directions.has('right')) - Number(directions.has('left')), WALK_SPEED * dt);
    },
  };
}

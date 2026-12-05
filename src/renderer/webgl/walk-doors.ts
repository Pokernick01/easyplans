import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Door } from '@/types/elements';
import type { Point } from '@/types/geometry';
import { wallOpenings } from './wall-openings';

export const defaultDoorOpen = (door: Door) => (door.openAngle ?? 90) >= 30;

export function walkDoors(plan: PlanModel) {
  return plan.walls.filter((wall) => wall.visible && wall.thickness > 0).flatMap((wall) => {
    const dx = wall.end.x - wall.start.x;
    const dy = wall.end.y - wall.start.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.001) return [];
    const ux = dx / length;
    const uy = dy / length;
    return wallOpenings(wall, length, wall.height, plan.doors).flatMap(({ element, start, end }) => {
      if (element.type !== 'door' || element.doorStyle === 'revolving') return [];
      const along = (start + end) / 2;
      const center = { x: wall.start.x + ux * along, y: wall.start.y + uy * along };
      return [{
        door: element,
        center,
        approaches: [-1, 1].map((side) => ({
          x: center.x - uy * (wall.thickness / 2 + 0.22) * side,
          y: center.y + ux * (wall.thickness / 2 + 0.22) * side,
        })),
        inThreshold(point: Point) {
          const x = point.x - center.x;
          const y = point.y - center.y;
          return Math.abs(x * ux + y * uy) < (end - start) / 2 + 0.17 &&
            Math.abs(-x * uy + y * ux) < wall.thickness / 2 + 0.18;
        },
      }];
    });
  });
}

import type { Elements } from '@/engine/geometry/floor-edits';
import { useProjectStore } from './project-store';
import { useUIStore } from './ui-store';

/** What an upper floor is lined up with: the structure of the floor under it. */
const GUIDES = new Set(['wall', 'door', 'window', 'stair']);

let cached: { from: Elements; guides: Elements } | null = null;

/** Visible walls, openings and stairs of the floor under the active one, or null on the lowest floor. */
export function floorBelow(): Elements | null {
  const { project } = useProjectStore.getState();
  const from = project.floors[project.activeFloorIndex - 1]?.elements;
  if (!from) return null;
  if (cached?.from !== from) {
    cached = { from, guides: Object.fromEntries(Object.entries(from).filter(([, el]) => el.visible && GUIDES.has(el.type))) };
  }
  return cached.guides;
}

let merged: { elements: Elements; below: Elements; all: Elements } | null = null;

/** Elements to snap to: the given ones, plus the floor below while it is shown. */
export function withFloorBelow(elements: Elements): Elements {
  const below = useUIStore.getState().showFloorBelow ? floorBelow() : null;
  if (!below) return elements;
  // The same object each time lets the snapping code reuse its work between mouse moves.
  if (merged?.elements !== elements || merged.below !== below) merged = { elements, below, all: { ...below, ...elements } };
  return merged.all;
}

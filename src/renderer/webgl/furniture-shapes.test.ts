import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { allStamps } from '@/library';
import { modelAssets } from '@/library/model-assets';
import { buildPlanModelFromState } from '@/engine/geometry/plan-model';
import { useProjectStore } from '@/store/project-store';
import { box, furniture, openPlan } from '@/test/plan';
import { furnitureShapes, supportUnder } from './furniture-shapes';
import { buildWalkNavigation } from './walk-navigation';

const CEILING = 2.8;

function build(id: string, w: number, d: number): THREE.Box3 {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial();
  furnitureShapes[id].build({
    w, d, ceiling: CEILING, seated: false,
    tint: (usual) => usual, paint: () => material, glow: () => material, glass: () => material,
    add(geometry, surface) {
      const mesh = new THREE.Mesh(geometry, surface);
      group.add(mesh);
      return mesh;
    },
  });
  expect(group.children.length).toBeGreaterThan(1);
  group.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(group, true);
}

const shaped = allStamps.filter((stamp) => Object.hasOwn(furnitureShapes, stamp.id));

describe('3D furniture', () => {
  it('has a model or a shape for every symbol', () => {
    expect(allStamps.filter(({ id }) => !Object.hasOwn(modelAssets, id) && !Object.hasOwn(furnitureShapes, id)).map(({ id }) => id)).toEqual([]);
    const known = new Set(allStamps.map(({ id }) => id));
    expect(Object.keys(furnitureShapes).filter((id) => !known.has(id))).toEqual([]);
  });

  it.each(shaped.map((stamp) => [stamp.id, stamp] as const))('%s fits its footprint at any size', (id, stamp) => {
    for (const [sx, sz] of [[1, 1], [1.6, 1], [0.7, 0.8]]) {
      const w = stamp.width * sx;
      const d = stamp.depth * sz;
      const { min, max } = build(id, w, d);
      for (const value of [...min.toArray(), ...max.toArray()]) expect(Number.isFinite(value)).toBe(true);
      // People keep their size, so only their usual footprint has to hold them.
      if (stamp.category === 'people' && (sx !== 1 || sz !== 1)) continue;
      const slack = stamp.category === 'people' ? 0.1 : 0.045;
      expect(min.x, 'left').toBeGreaterThan(-w / 2 - slack);
      expect(max.x, 'right').toBeLessThan(w / 2 + slack);
      expect(min.z, 'back').toBeGreaterThan(-d / 2 - slack);
      expect(max.z, 'front').toBeLessThan(d / 2 + slack);
      const { mount, at = 0 } = furnitureShapes[id];
      if (mount === 'ceiling') expect(min.y, 'headroom').toBeGreaterThan(-1.2);
      else if (mount === 'wall') expect(at + min.y).toBeGreaterThan(0.4);
      else {
        expect(min.y, 'floor').toBeGreaterThan(-0.02);
        expect(max.y, 'top').toBeLessThanOrEqual(CEILING + 0.001);
      }
    }
  });

  it('stands small things on the furniture under them', () => {
    const counter = furniture('counter', 2, 2, { stampId: 'counter', width: 1, depth: 0.6, rotation: 90 });
    const chair = furniture('chair', 5, 5, { stampId: 'chair', width: 0.5, depth: 0.5 });
    const microwave = (x: number, y: number) => furniture('microwave', x, y, { stampId: 'microwave', width: 0.5, depth: 0.35 });
    expect(supportUnder(microwave(2, 2.4), [counter, chair])).toEqual({ height: 0.9, seat: false });
    expect(supportUnder(microwave(2.4, 2), [counter, chair])).toEqual({ height: 0, seat: false });
    expect(supportUnder(microwave(5, 5), [counter, chair])).toEqual({ height: 0, seat: true });
    expect(supportUnder(microwave(2, 2), [{ ...counter, visible: false }])).toEqual({ height: 0, seat: false });
  });
});

describe('walking', () => {
  const walkAcross = (stampId: string, width: number, depth: number) => {
    openPlan([...box(6, 4), furniture('piece', 3, 2, { stampId, width, depth })]);
    const plan = buildPlanModelFromState(useProjectStore.getState());
    return buildWalkNavigation(plan, { x: 0, y: 0, width: 6, height: 4 }).move({ x: 1, y: 2 }, { x: 4, y: 0 }).x;
  };

  it('goes over rugs and under lamps, not through a sofa', () => {
    expect(walkAcross('rug-rectangular', 1.5, 3.9)).toBeCloseTo(5, 1);
    expect(walkAcross('chandelier', 0.6, 3.9)).toBeCloseTo(5, 1);
    expect(walkAcross('sofa-3seat', 0.8, 3.9)).toBeLessThan(2.6);
  });
});

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { modelAssets } from '@/library/model-assets';

/**
 * 3D pieces built from their real size, for the symbols that have no model file.
 *
 * Each one is drawn around its center with its back toward -z, like the plan
 * symbol. Heights count up from the floor, or from where the piece is mounted.
 */
export interface ShapeKit {
  /** Size of the footprint in meters. */
  w: number;
  d: number;
  /** Height from the floor to the ceiling. */
  ceiling: number;
  /** Whether there is a chair, sofa or bed under it. */
  seated: boolean;
  /** The color chosen for this piece, or its usual one. */
  tint: (usual: string) => string;
  paint: (color: string, roughness?: number, metalness?: number) => THREE.Material;
  /** Lit from inside, for lamps. */
  glow: (color: string) => THREE.Material;
  glass: () => THREE.Material;
  add: (geometry: THREE.BufferGeometry, material: THREE.Material) => THREE.Mesh;
}

export interface FurnitureShape {
  /** Where it goes. Small things rest on the furniture under them. */
  mount?: 'ceiling' | 'wall' | 'ground' | 'tabletop';
  /** Height of the center of something hung on a wall. */
  at?: number;
  /** Cut together with the walls in the cutaway view. */
  cut?: boolean;
  build: (kit: ShapeKit) => void;
}

const steel = (k: ShapeKit) => k.paint('#c3c6c5', 0.32, 0.6);
const dark = (k: ShapeKit) => k.paint('#2f3436', 0.42, 0.1);
const darkGlass = (k: ShapeKit) => k.paint('#1f2527', 0.12, 0.2);
const ceramic = (k: ShapeKit) => k.paint(k.tint('#ebeae3'), 0.24);
const enamel = (k: ShapeKit) => k.paint(k.tint('#e9e8e3'), 0.36);
const worktop = (k: ShapeKit) => k.paint('#d9d4c9', 0.38);

// ---------------------------------------------------------------------------
// Parts. `y` is always the bottom of the part.
// ---------------------------------------------------------------------------

function block(
  k: ShapeKit, material: THREE.Material,
  x: number, y: number, z: number, w: number, h: number, d: number, radius = 0,
): THREE.Mesh {
  const round = Math.min(radius, w * 0.49, h * 0.49, d * 0.49);
  const geometry = round > 0 ? new RoundedBoxGeometry(w, h, d, 3, round) : new THREE.BoxGeometry(w, h, d);
  const mesh = k.add(geometry, material);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}

/** An upright cylinder or cone; `squash` makes it oval. */
function tube(
  k: ShapeKit, material: THREE.Material,
  x: number, y: number, z: number, radius: number, h: number, top = radius, squash = 1,
): THREE.Mesh {
  const mesh = k.add(new THREE.CylinderGeometry(top, radius, h, 28), material);
  mesh.position.set(x, y + h / 2, z);
  mesh.scale.z = squash;
  return mesh;
}

/** A disc facing the front, such as a dial or the door of a washer. */
function dial(k: ShapeKit, material: THREE.Material, x: number, y: number, z: number, radius: number, thickness: number): THREE.Mesh {
  const mesh = k.add(new THREE.CylinderGeometry(radius, radius, thickness, 28), material);
  mesh.position.set(x, y, z);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

function hoop(k: ShapeKit, material: THREE.Material, x: number, y: number, z: number, radius: number, thickness: number): THREE.Mesh {
  const mesh = k.add(new THREE.TorusGeometry(radius, thickness, 8, 32), material);
  mesh.position.set(x, y, z);
  return mesh;
}

type Spot = [x: number, y: number, z: number];

/** A round bar between two points. */
function rod(k: ShapeKit, material: THREE.Material, from: Spot, to: Spot, radius: number): THREE.Mesh {
  const start = new THREE.Vector3(...from);
  const along = new THREE.Vector3(...to).sub(start);
  const length = along.length();
  const mesh = k.add(new THREE.CapsuleGeometry(radius, length, 4, 10), material);
  mesh.position.copy(start).addScaledVector(along, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.divideScalar(length || 1));
  return mesh;
}

function ball(k: ShapeKit, material: THREE.Material, x: number, y: number, z: number, radius: number): THREE.Mesh {
  const mesh = k.add(new THREE.SphereGeometry(radius, 20, 14), material);
  mesh.position.set(x, y, z);
  return mesh;
}

interface Opening { x: number; z: number; w: number; d: number }

function roundedPath<T extends THREE.Path>(path: T, { x, z, w, d }: Opening, radius: number): T {
  const r = Math.min(radius, w / 2, d / 2);
  // Extruding upward turns the drawing over, so depth is negated here.
  const left = x - w / 2;
  const right = x + w / 2;
  const low = -z - d / 2;
  const high = -z + d / 2;
  path.moveTo(left + r, low);
  path.lineTo(right - r, low);
  path.quadraticCurveTo(right, low, right, low + r);
  path.lineTo(right, high - r);
  path.quadraticCurveTo(right, high, right - r, high);
  path.lineTo(left + r, high);
  path.quadraticCurveTo(left, high, left, high - r);
  path.lineTo(left, low + r);
  path.quadraticCurveTo(left, low, left + r, low);
  return path;
}

/** A slab with a hole through it: the rim of a tub, a worktop around a basin. */
function rim(
  k: ShapeKit, material: THREE.Material, y: number, h: number, outer: Opening, hole: Opening, radius = 0.03,
): void {
  const shape = roundedPath(new THREE.Shape(), outer, radius);
  shape.holes = [roundedPath(new THREE.Path(), hole, Math.max(0.01, radius * 0.8))];
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 6 });
  geometry.rotateX(-Math.PI / 2);
  k.add(geometry, material).position.y = y;
}

function faucet(k: ShapeKit, x: number, y: number, z: number, height: number, reach: number): void {
  rod(k, steel(k), [x, y, z], [x, y + height, z], 0.013);
  rod(k, steel(k), [x, y + height, z], [x, y + height, z + reach], 0.011);
  rod(k, steel(k), [x, y + height, z + reach], [x, y + height - 0.035, z + reach], 0.011);
}

// ---------------------------------------------------------------------------
// Cabinets and appliances
// ---------------------------------------------------------------------------

/** How far door fronts sit behind the edge of the footprint, leaving room for handles. */
const FRONT = 0.02;

function carcass(k: ShapeKit, material: THREE.Material, y: number, h: number): void {
  block(k, material, 0, y, -FRONT, k.w, h, k.d - 2 * FRONT);
}

/** A row of doors across the front, with handles where they meet. */
function doors(k: ShapeKit, material: THREE.Material, y: number, h: number, count: number, handleAt = 0.5): void {
  const width = k.w / count;
  for (let i = 0; i < count; i++) {
    const x = -k.w / 2 + width * (i + 0.5);
    block(k, material, x, y + 0.004, k.d / 2 - FRONT * 1.5, width - 0.008, h - 0.008, FRONT, 0.004);
    const side = count === 1 || i % 2 === 0 ? 1 : -1;
    const grip = Math.min(0.2, h * 0.3);
    block(k, steel(k), x + side * (width / 2 - 0.045), y + h * handleAt - grip / 2, k.d / 2 - 0.012, 0.014, grip, 0.016, 0.005);
  }
}

function baseCabinet(k: ShapeKit, height: number): void {
  const wood = k.paint(k.tint('#b89a78'), 0.66);
  block(k, dark(k), 0, 0, -0.04, k.w - 0.02, 0.1, k.d - 0.1);
  carcass(k, k.paint('#a88b6b', 0.7), 0.1, height - 0.1);
  doors(k, wood, 0.1, height - 0.1, Math.max(1, Math.round(k.w / 0.5)), 0.82);
}

function basin(k: ShapeKit, material: THREE.Material, y: number, h: number, hole: Opening): void {
  rim(k, material, y, h, hole, { ...hole, w: hole.w - 0.024, d: hole.d - 0.024 }, 0.03);
  block(k, material, hole.x, y, hole.z, hole.w - 0.01, 0.012, hole.d - 0.01);
  tube(k, dark(k), hole.x, y + 0.012, hole.z, 0.022, 0.003);
}

function stove(columns: number): FurnitureShape {
  return {
    build(k) {
      const body = k.paint(k.tint('#cfd0cd'), 0.34, 0.35);
      const front = k.d / 2 - FRONT;
      block(k, dark(k), 0, 0, -0.03, k.w - 0.03, 0.08, k.d - 0.1);
      block(k, body, 0, 0.08, -FRONT / 2, k.w, 0.8, k.d - FRONT, 0.008);
      block(k, darkGlass(k), 0, 0.26, front, k.w * 0.8, 0.36, 0.008);
      rod(k, steel(k), [-k.w * 0.38, 0.68, front + 0.008], [k.w * 0.38, 0.68, front + 0.008], 0.009);
      for (let i = 0; i < columns + 1; i++) {
        dial(k, dark(k), k.w * ((i + 0.5) / (columns + 1) - 0.5) * 0.84, 0.79, front + 0.006, 0.02, 0.018);
      }
      block(k, dark(k), 0, 0.88, 0, k.w, 0.02, k.d, 0.004);
      block(k, body, 0, 0.9, -k.d / 2 + 0.012, k.w, 0.05, 0.024);
      const radius = Math.min(k.w / columns, k.d / 2) * 0.32;
      for (let column = 0; column < columns; column++) {
        for (const row of [-1, 1]) {
          const x = k.w * ((column + 0.5) / columns - 0.5);
          const z = row * k.d * 0.235 + 0.01;
          tube(k, steel(k), x, 0.9, z, radius * 0.5, 0.012);
          hoop(k, k.paint('#17191a', 0.7, 0.2), x, 0.918, z, radius, 0.006).rotation.x = Math.PI / 2;
          for (const [dx, dz] of [[1, 0], [0, 1]]) {
            block(k, k.paint('#17191a', 0.7, 0.2), x, 0.914, z, dx ? radius * 2 : 0.009, 0.009, dz ? radius * 2 : 0.009);
          }
        }
      }
    },
  };
}

function frontLoader(glazed: boolean): FurnitureShape {
  return {
    build(k) {
      const front = k.d / 2 - FRONT;
      const radius = Math.min(k.w * 0.3, 0.22);
      block(k, enamel(k), 0, 0.015, -FRONT / 2, k.w, 0.835, k.d - FRONT, 0.015);
      block(k, k.paint('#d3d4d0', 0.4), 0, 0.72, front, k.w - 0.02, 0.11, 0.006);
      dial(k, steel(k), k.w * 0.3, 0.775, front + 0.008, 0.026, 0.02);
      block(k, dark(k), -k.w * 0.05, 0.755, front + 0.003, k.w * 0.26, 0.04, 0.006);
      dial(k, glazed ? darkGlass(k) : enamel(k), 0, 0.4, front + 0.003, radius, 0.016);
      hoop(k, steel(k), 0, 0.4, front + 0.004, radius, 0.014);
      if (!glazed) block(k, steel(k), radius * 0.8, 0.36, front + 0.012, 0.016, 0.08, 0.012);
    },
  };
}

function closet(k: ShapeKit, height: number): THREE.Material {
  const wood = k.paint(k.tint('#b08d68'), 0.62);
  block(k, dark(k), 0, 0, -0.03, k.w - 0.02, 0.07, k.d - 0.08);
  carcass(k, k.paint('#94744f', 0.7), 0.07, height - 0.07);
  return wood;
}

// ---------------------------------------------------------------------------
// Glass fronts
// ---------------------------------------------------------------------------

function glazing(k: ShapeKit, y: number, h: number, columns: number, sliding: boolean): void {
  const frame = k.paint(k.tint('#5b6163'), 0.35, 0.5);
  const post = Math.min(0.05, k.w * 0.05);
  for (const edge of [y, y + h - post]) block(k, frame, 0, edge, 0, k.w, post, k.d);
  for (const side of [-1, 1]) block(k, frame, side * (k.w - post) / 2, y, 0, post, h, k.d);
  const inside = k.w - 2 * post;
  const width = inside / columns;
  for (let i = 0; i < columns; i++) {
    const x = -inside / 2 + width * (i + 0.5);
    const z = sliding ? (i % 2 ? 1 : -1) * k.d * 0.2 : 0;
    block(k, k.glass(), x, y + post, z, width, h - 2 * post, 0.008);
    if (sliding) {
      for (const side of [-1, 1]) block(k, frame, x + side * (width / 2 - 0.015), y + post, z, 0.03, h - 2 * post, k.d * 0.3);
    } else if (i) {
      block(k, frame, x - width / 2, y + post, 0, 0.045, h - 2 * post, k.d * 0.9);
    }
  }
}

// ---------------------------------------------------------------------------
// People, as plain mannequins
// ---------------------------------------------------------------------------

interface Pose {
  height: number;
  shirt: string;
  /** Seat height for someone sitting. */
  seat?: number;
  /** Length of a step, for someone walking toward -z. */
  stride?: number;
}

function person(k: ShapeKit, x: number, z: number, { height: H, shirt, seat, stride = 0 }: Pose): void {
  const skin = k.paint('#c39f83', 0.75);
  const top = k.paint(shirt, 0.85);
  const trousers = k.paint('#4d5358', 0.88);
  const shoes = k.paint('#33302d', 0.7);
  const hip = seat === undefined ? H * 0.5 : seat + H * 0.055;
  const shoulder = hip + H * 0.31;
  const ahead = stride ? -1 : 1;

  const trunk = k.add(new THREE.CapsuleGeometry(H * 0.082, H * 0.2, 6, 16), top);
  trunk.position.set(x, (hip + shoulder) / 2, z);
  trunk.scale.set(1.18, 1, 0.78);
  rod(k, skin, [x, shoulder, z], [x, shoulder + H * 0.055, z], H * 0.028);
  ball(k, skin, x, shoulder + H * 0.115, z, H * 0.064).scale.set(0.88, 1.12, 1);

  for (const side of [-1, 1]) {
    const leg = x + side * H * 0.052;
    const step = side * stride;
    let foot: Spot;
    if (seat === undefined) {
      foot = [leg, H * 0.045, z + step];
      const knee: Spot = [leg, H * 0.27, z + step * 0.45 + ahead * (stride ? H * 0.025 : 0)];
      rod(k, trousers, [leg, hip, z], knee, H * 0.042);
      rod(k, trousers, knee, foot, H * 0.032);
    } else {
      const knee: Spot = [leg, hip, z + H * 0.16];
      foot = [leg, H * 0.04, z + H * 0.165];
      rod(k, trousers, [leg, hip, z], knee, H * 0.042);
      rod(k, trousers, knee, foot, H * 0.032);
    }
    block(k, shoes, foot[0], 0, foot[2] + ahead * H * 0.022, H * 0.05, H * 0.036, H * 0.125, H * 0.016);

    const arm = x + side * H * 0.118;
    const swing = seat === undefined ? -step * 0.6 : H * 0.05;
    const elbow: Spot = [arm + side * H * 0.012, shoulder - H * 0.17, z + swing * 0.6];
    const hand: Spot = seat === undefined
      ? [arm + side * H * 0.012, shoulder - H * 0.33, z + swing]
      : [leg, hip + H * 0.06, z + H * 0.13];
    rod(k, top, [arm, shoulder - H * 0.02, z], elbow, H * 0.026);
    rod(k, skin, elbow, hand, H * 0.02);
  }
}

// ---------------------------------------------------------------------------
// The pieces
// ---------------------------------------------------------------------------

export const furnitureShapes: Record<string, FurnitureShape> = {
  // Furniture
  wardrobe: {
    build(k) {
      const wood = closet(k, 2);
      doors(k, wood, 0.07, 1.91, Math.max(2, Math.round(k.w / 0.55)));
      block(k, wood, 0, 1.98, 0, k.w, 0.03, k.d);
    },
  },
  'closet-hinged': {
    build(k) {
      const wood = closet(k, 2.3);
      doors(k, wood, 0.07, 1.68, 2);
      doors(k, wood, 1.75, 0.53, 2, 0.25);
      block(k, wood, 0, 2.28, 0, k.w, 0.03, k.d);
    },
  },
  'closet-sliding': {
    build(k) {
      const wood = closet(k, 2.3);
      const front = k.d / 2 - FRONT;
      const width = k.w / 2 + 0.03;
      block(k, wood, -k.w / 2 + width / 2, 0.09, front - 0.022, width, 2.16, 0.018, 0.003);
      block(k, wood, k.w / 2 - width / 2, 0.09, front + 0.004, width, 2.16, 0.018, 0.003);
      for (const y of [0.07, 2.25]) block(k, steel(k), 0, y, front - 0.008, k.w, 0.025, 0.05);
      for (const side of [-1, 1]) {
        block(k, steel(k), side * k.w * 0.45, 0.95, front + (side > 0 ? 0.013 : -0.012), 0.025, 0.3, 0.006);
      }
      block(k, wood, 0, 2.28, 0, k.w, 0.03, k.d);
    },
  },
  'closet-walkin': {
    build(k) {
      const wood = k.paint(k.tint('#b9976f'), 0.62);
      const side = k.w * 0.2;
      const back = k.d * 0.12;
      const height = 2.2;
      const fabrics = ['#7f8f92', '#c9b7a0', '#8d6e63', '#e2ddd2', '#5f6b70', '#a9917d'];
      block(k, wood, 0, 0, -k.d / 2 + 0.01, k.w, height, 0.02);
      for (const edge of [-1, 1]) {
        block(k, wood, edge * (k.w / 2 - 0.01), 0, 0, 0.02, height, k.d);
        for (const z of [-1, 1]) block(k, wood, edge * (k.w - side) / 2, 0, z * (k.d / 2 - 0.01), side, height, 0.02);
        for (const y of [0.08, height - 0.03]) block(k, wood, edge * (k.w - side) / 2, y, 0, side, 0.025, k.d);
      }
      // Shelves with folded clothes on the left, a rail on the right.
      for (let i = 1; i < 5; i++) {
        const y = 0.08 + i * 0.42;
        block(k, wood, -(k.w - side) / 2, y, 0, side, 0.022, k.d);
        for (let j = 0; j < 3; j++) {
          block(k, k.paint(fabrics[(i + j) % fabrics.length], 0.95), -(k.w - side) / 2, y + 0.022, k.d * (j - 1) * 0.28,
            side * 0.7, 0.08 + ((i * 2 + j) % 3) * 0.035, k.d * 0.2, 0.02);
        }
      }
      const rail = (k.w - side) / 2;
      rod(k, steel(k), [rail, 1.85, -k.d / 2 + 0.03], [rail, 1.85, k.d / 2 - 0.03], 0.012);
      const garments = Math.max(4, Math.floor(k.d / 0.13));
      for (let i = 0; i < garments; i++) {
        const length = 0.75 + ((i * 5) % 4) * 0.13;
        block(k, k.paint(fabrics[i % fabrics.length], 0.95), rail, 1.81 - length, k.d * ((i + 0.5) / garments - 0.5) * 0.9,
          side * 0.78, length, 0.055, 0.02);
      }
      block(k, wood, 0, 1.7, -k.d / 2 + back / 2, k.w - 2 * side, 0.025, back);
      block(k, wood, 0, 1.2, -k.d / 2 + back / 2, k.w - 2 * side, 0.025, back);
    },
  },
  'tv-stand': {
    build(k) {
      const wood = k.paint(k.tint('#8f6d4b'), 0.6);
      for (const x of [-1, 1]) for (const z of [-1, 1]) tube(k, dark(k), x * (k.w / 2 - 0.08), 0, z * (k.d / 2 - 0.07), 0.013, 0.12, 0.02);
      carcass(k, wood, 0.12, 0.34);
      doors(k, wood, 0.12, 0.34, Math.max(2, Math.round(k.w / 0.6)), 0.7);
      block(k, wood, 0, 0.46, 0, k.w, 0.03, k.d, 0.006);
      const width = Math.min(k.w * 0.88, 1.7);
      const height = width * 0.565;
      block(k, dark(k), 0, 0.49, -k.d * 0.1, width * 0.32, 0.012, Math.min(0.2, k.d * 0.5));
      block(k, dark(k), 0, 0.5, -k.d * 0.1, 0.05, 0.08, 0.03);
      block(k, dark(k), 0, 0.56, -k.d * 0.1, width, height, 0.035, 0.008);
      block(k, darkGlass(k), 0, 0.57, -k.d * 0.1 + 0.018, width - 0.02, height - 0.02, 0.003);
    },
  },

  // Bathroom
  bathtub: {
    build(k) {
      const tub = ceramic(k);
      const outer = { x: 0, z: 0, w: k.w, d: k.d };
      const hole = { x: 0, z: 0, w: k.w - 0.14, d: k.d - 0.14 };
      rim(k, tub, 0, 0.56, outer, hole, 0.11);
      block(k, tub, 0, 0.05, 0, k.w - 0.1, 0.1, k.d - 0.1, 0.02);
      tube(k, steel(k), k.w / 2 - 0.2, 0.15, 0, 0.028, 0.004);
      faucet(k, -k.w / 2 + 0.04, 0.56, 0, 0.12, 0);
      rod(k, steel(k), [-k.w / 2 + 0.04, 0.68, 0], [-k.w / 2 + 0.18, 0.66, 0], 0.013);
      for (const z of [-0.09, 0.09]) tube(k, steel(k), -k.w / 2 + 0.04, 0.56, z, 0.018, 0.05);
    },
  },
  shower: {
    cut: true,
    build(k) {
      // Glass along the two sides where the symbol draws it; the other two meet walls.
      const post = 0.025;
      const height = 2;
      rim(k, ceramic(k), 0, 0.07, { x: 0, z: 0, w: k.w, d: k.d }, { x: 0, z: 0, w: k.w - 0.09, d: k.d - 0.09 }, 0.02);
      block(k, ceramic(k), 0, 0, 0, k.w - 0.05, 0.035, k.d - 0.05);
      tube(k, steel(k), 0, 0.035, 0, 0.045, 0.004);
      const x = -k.w / 2 + post / 2;
      const z = -k.d / 2 + post / 2;
      for (const [px, pz] of [[x, z], [-x, z], [x, -z]]) block(k, steel(k), px, 0.07, pz, post, height - 0.07, post);
      for (const y of [0.07, height - post]) {
        block(k, steel(k), 0, y, z, k.w, post, post);
        block(k, steel(k), x, y, 0, post, post, k.d);
      }
      block(k, k.glass(), 0, 0.09, z, k.w - 2 * post, height - 0.12, 0.008);
      block(k, k.glass(), x, 0.09, 0, 0.008, height - 0.12, k.d - 2 * post);
      block(k, steel(k), x + 0.03, 0.95, k.d * 0.2, 0.016, 0.24, 0.016, 0.006);
      // The head hangs from the wall on the right.
      const wall = k.w / 2 - 0.03;
      rod(k, steel(k), [wall, 1, 0], [wall, 2.02, 0], 0.011);
      rod(k, steel(k), [wall, 2.02, 0], [wall - 0.28, 2.02, 0], 0.011);
      tube(k, steel(k), wall - 0.28, 1.985, 0, 0.09, 0.015);
      block(k, steel(k), wall, 1.02, 0, 0.03, 0.05, 0.16, 0.01);
    },
  },
  bidet: {
    build(k) {
      const squash = k.d / k.w;
      const radius = k.w / 2 - 0.01;
      tube(k, ceramic(k), 0, 0, -0.02, radius * 0.62, 0.22, radius * 0.7, squash * 0.95);
      tube(k, ceramic(k), 0, 0.2, 0, radius * 0.7, 0.18, radius, squash);
      tube(k, k.paint('#c5d3d1', 0.18), 0, 0.374, k.d * 0.06, radius * 0.62, 0.008, radius * 0.64, squash * 0.9);
      faucet(k, 0, 0.38, -k.d * 0.33, 0.1, 0.1);
    },
  },

  // Kitchen
  'stove-4burner': stove(2),
  'stove-6burner': stove(3),
  fridge: {
    build(k) {
      const body = k.paint(k.tint('#d0d2d0'), 0.3, 0.42);
      const height = 1.8;
      const freezer = height * 0.3;
      const front = k.d / 2 - FRONT;
      block(k, dark(k), 0, 0, -0.03, k.w - 0.03, 0.05, k.d - 0.09);
      block(k, k.paint('#8f9291', 0.5, 0.2), 0, 0.05, -0.04, k.w, height - 0.05, k.d - 0.08, 0.008);
      block(k, body, 0, 0.06, front - 0.02, k.w, height - freezer - 0.066, 0.045, 0.012);
      block(k, body, 0, height - freezer, front - 0.02, k.w, freezer, 0.045, 0.012);
      for (const [y, h] of [[height - freezer - 0.62, 0.55], [height - freezer + 0.05, 0.3]]) {
        block(k, steel(k), k.w * 0.4, y, front + 0.01, 0.02, h, 0.02, 0.007);
      }
    },
  },
  'kitchen-sink': {
    build(k) {
      const top = 0.9;
      const hole = { x: 0, z: k.d * 0.06, w: k.w * 0.8, d: k.d * 0.66 };
      const wood = k.paint(k.tint('#b89a78'), 0.66);
      const shell = { x: 0, z: -FRONT, w: k.w, d: k.d - 2 * FRONT };
      block(k, dark(k), 0, 0, -0.04, k.w - 0.02, 0.1, k.d - 0.1);
      carcass(k, k.paint('#a88b6b', 0.7), 0.1, 0.56);
      rim(k, k.paint('#a88b6b', 0.7), 0.66, 0.21, shell, { ...hole, d: Math.min(hole.d, shell.d - 0.1) }, 0.012);
      doors(k, wood, 0.1, 0.76, Math.max(1, Math.round(k.w / 0.5)), 0.82);
      rim(k, worktop(k), top - 0.035, 0.035, { x: 0, z: 0, w: k.w, d: k.d }, hole, 0.012);
      basin(k, steel(k), top - 0.2, 0.202, { ...hole, d: Math.min(hole.d, shell.d - 0.1) });
      faucet(k, 0, top, -k.d * 0.38, 0.26, k.d * 0.3);
    },
  },
  counter: {
    build(k) {
      baseCabinet(k, 0.865);
      block(k, worktop(k), 0, 0.865, 0, k.w, 0.035, k.d, 0.006);
    },
  },
  dishwasher: {
    build(k) {
      const front = k.d / 2 - FRONT;
      block(k, dark(k), 0, 0, -0.03, k.w - 0.02, 0.1, k.d - 0.1);
      block(k, k.paint('#8f9291', 0.5, 0.2), 0, 0.1, -FRONT, k.w, 0.75, k.d - 2 * FRONT);
      block(k, k.paint(k.tint('#cfd1cf'), 0.32, 0.4), 0, 0.105, front - 0.008, k.w - 0.008, 0.62, 0.025, 0.006);
      block(k, k.paint(k.tint('#cfd1cf'), 0.32, 0.4), 0, 0.73, front - 0.008, k.w - 0.008, 0.12, 0.025, 0.006);
      block(k, darkGlass(k), k.w * 0.18, 0.77, front + 0.006, k.w * 0.3, 0.035, 0.004);
      rod(k, steel(k), [-k.w * 0.36, 0.67, front + 0.012], [k.w * 0.36, 0.67, front + 0.012], 0.009);
    },
  },
  microwave: {
    mount: 'tabletop',
    build(k) {
      const front = k.d / 2 - FRONT;
      const window = k.w * 0.62;
      block(k, k.paint(k.tint('#c9cbc9'), 0.34, 0.35), 0, 0.01, -FRONT / 2, k.w, 0.28, k.d - FRONT, 0.01);
      block(k, darkGlass(k), -k.w * 0.15, 0.04, front, window, 0.22, 0.008);
      block(k, dark(k), k.w * 0.34, 0.03, front, k.w * 0.24, 0.24, 0.006);
      dial(k, steel(k), k.w * 0.34, 0.1, front + 0.008, 0.026, 0.016);
      block(k, steel(k), k.w * 0.18, 0.06, front + 0.01, 0.014, 0.18, 0.014, 0.005);
    },
  },

  // Outdoor
  'parking-spot': {
    mount: 'ground',
    build(k) {
      const line = k.paint(k.tint('#f0eee6'), 0.9);
      block(k, k.paint('#8b8c89', 0.95), 0, 0, 0, k.w, 0.006, k.d);
      for (const side of [-1, 1]) block(k, line, 0, 0.006, side * (k.d / 2 - 0.05), k.w, 0.003, 0.1);
      block(k, line, -k.w / 2 + 0.05, 0.006, 0, 0.1, 0.003, k.d);
      block(k, k.paint('#b9b5ab', 0.9), -k.w / 2 + 0.55, 0.006, 0, 0.15, 0.1, Math.min(1.8, k.d * 0.7), 0.03);
    },
  },
  pool: {
    build(k) {
      const outer = { x: 0, z: 0, w: k.w, d: k.d };
      const edge = Math.min(0.24, Math.min(k.w, k.d) * 0.12);
      rim(k, k.paint('#dcd6c9', 0.8), 0, 0.09, outer, { x: 0, z: 0, w: k.w - 2 * edge, d: k.d - 2 * edge }, Math.min(k.w, k.d) * 0.08);
      block(k, k.paint(k.tint('#6fb3bf'), 0.07), 0, 0, 0, k.w - 1.4 * edge, 0.045, k.d - 1.4 * edge);
      const x = k.w / 2 - edge;
      for (const z of [-0.24, 0.24]) {
        rod(k, steel(k), [x + edge * 0.6, 0.09, z], [x + edge * 0.45, 0.72, z], 0.02);
        rod(k, steel(k), [x + edge * 0.45, 0.72, z], [x - 0.1, 0.72, z], 0.02);
        rod(k, steel(k), [x - 0.1, 0.72, z], [x - 0.13, 0.05, z], 0.02);
      }
      for (const y of [0.16, 0.4]) rod(k, steel(k), [x - 0.12, y, -0.24], [x - 0.12, y, 0.24], 0.016);
    },
  },

  // People
  'person-standing': {
    build: (k) => person(k, 0, 0, { height: 1.72, shirt: k.tint('#7d918b') }),
  },
  'person-walking': {
    build: (k) => person(k, 0, 0, { height: 1.72, shirt: k.tint('#a5785f'), stride: Math.min(0.19, k.d * 0.32) }),
  },
  'person-child': {
    build: (k) => person(k, 0, 0, { height: 1.15, shirt: k.tint('#c69a55') }),
  },
  'person-sitting': {
    build(k) {
      person(k, 0, -k.d * 0.27, { height: 1.7, shirt: k.tint('#7f87a0'), seat: 0.45 });
      // Something to sit on, unless there is a chair or a sofa already.
      if (k.seated) return;
      block(k, k.paint('#a17a54', 0.7), 0, 0.41, -k.d * 0.12, k.w * 0.86, 0.035, k.d * 0.7, 0.01);
      for (const x of [-1, 1]) for (const z of [-0.44, 0.18]) rod(k, k.paint('#654730', 0.7), [x * k.w * 0.36, 0.02, z * k.d], [x * k.w * 0.36, 0.41, z * k.d], 0.015);
    },
  },
  wheelchair: {
    build(k) {
      const frame = k.paint('#3c4245', 0.4, 0.4);
      const seat = k.paint('#2e3335', 0.85);
      const side = Math.min(k.w / 2 - 0.05, 0.29);
      const radius = 0.29;
      person(k, 0, -0.08, { height: 1.7, shirt: k.tint('#7d918b'), seat: 0.5 });
      block(k, seat, 0, 0.45, -0.02, side * 1.7, 0.045, 0.42, 0.015);
      block(k, seat, 0, 0.5, -0.24, side * 1.7, 0.42, 0.035, 0.012);
      for (const edge of [-1, 1]) {
        const x = edge * side;
        hoop(k, k.paint('#222526', 0.8), x, radius + 0.014, -0.05, radius, 0.014).rotation.y = Math.PI / 2;
        hoop(k, steel(k), x + edge * 0.022, radius + 0.014, -0.05, radius * 0.86, 0.006).rotation.y = Math.PI / 2;
        for (let i = 0; i < 6; i++) {
          const angle = (i * Math.PI) / 6;
          const y = Math.sin(angle) * radius;
          const z = Math.cos(angle) * radius;
          rod(k, steel(k), [x, radius + 0.014 - y, -0.05 - z], [x, radius + 0.014 + y, -0.05 + z], 0.0025);
        }
        const inner = edge * (side - 0.04);
        hoop(k, k.paint('#222526', 0.8), inner, 0.07, 0.26, 0.055, 0.014).rotation.y = Math.PI / 2;
        rod(k, frame, [inner, 0.1, 0.26], [inner, 0.46, 0.2], 0.012);
        rod(k, frame, [inner, 0.46, 0.2], [inner, 0.46, -0.24], 0.012);
        rod(k, frame, [inner, 0.3, -0.24], [inner, 0.95, -0.25], 0.012);
        rod(k, frame, [inner, 0.95, -0.25], [inner, 0.95, -0.32], 0.015);
        rod(k, frame, [inner, 0.68, -0.22], [inner, 0.68, 0.1], 0.016);
      }
      block(k, frame, 0, 0.0, 0.29, side * 1.2, 0.018, 0.1);
    },
  },
  'group-people': {
    build(k) {
      const spread = k.w * 0.28;
      person(k, 0, -k.d * 0.2, { height: 1.78, shirt: '#8a8478' });
      person(k, -spread, k.d * 0.12, { height: 1.66, shirt: k.tint('#a5785f') });
      person(k, spread, k.d * 0.12, { height: 1.72, shirt: '#6f8792' });
    },
  },

  // Lighting
  'table-lamp': {
    mount: 'tabletop',
    build(k) {
      const r = Math.min(k.w, k.d) / 2;
      tube(k, k.paint(k.tint('#8f7a62'), 0.5), 0, 0, 0, r * 0.6, 0.018);
      tube(k, k.paint(k.tint('#8f7a62'), 0.5), 0, 0.018, 0, r * 0.3, 0.2, r * 0.16);
      tube(k, k.glow('#f6e7c8'), 0, 0.22, 0, r, 0.19, r * 0.7);
    },
  },
  'ceiling-lamp': {
    mount: 'ceiling',
    build(k) {
      const r = Math.min(k.w, k.d) / 2;
      tube(k, k.paint(k.tint('#c8c6bf'), 0.4, 0.3), 0, -0.03, 0, r, 0.03);
      tube(k, k.glow('#f8efdb'), 0, -0.09, 0, r * 0.82, 0.06, r * 0.94);
    },
  },
  chandelier: {
    mount: 'ceiling',
    build(k) {
      const brass = k.paint(k.tint('#b08d4f'), 0.32, 0.65);
      const r = Math.min(k.w, k.d) / 2;
      tube(k, brass, 0, -0.03, 0, 0.055, 0.03);
      rod(k, brass, [0, -0.03, 0], [0, -0.66, 0], 0.008);
      ball(k, brass, 0, -0.68, 0, 0.05);
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const x = Math.cos(angle) * r * 0.86;
        const z = Math.sin(angle) * r * 0.86;
        rod(k, brass, [0, -0.68, 0], [x * 0.55, -0.74, z * 0.55], 0.008);
        rod(k, brass, [x * 0.55, -0.74, z * 0.55], [x, -0.66, z], 0.008);
        tube(k, brass, x, -0.655, z, 0.022, 0.012);
        tube(k, k.glow('#fbeecb'), x, -0.643, z, 0.013, 0.075, 0.009);
      }
    },
  },
  'wall-sconce': {
    mount: 'wall',
    at: 1.65,
    build(k) {
      block(k, k.paint(k.tint('#9b8a6c'), 0.4, 0.4), 0, -0.1, -k.d / 2 + 0.008, k.w * 0.5, 0.2, 0.016, 0.005);
      const shade = k.add(new THREE.CylinderGeometry(k.w / 2, k.w * 0.32, 0.17, 20, 1, false, -Math.PI / 2, Math.PI), k.glow('#f8ebce'));
      shade.position.set(0, 0.02, -k.d / 2 + 0.016);
      shade.scale.z = (k.d - 0.016) / (k.w / 2);
    },
  },
  'recessed-light': {
    mount: 'ceiling',
    build(k) {
      const r = Math.min(k.w, k.d) / 2;
      tube(k, k.paint(k.tint('#e6e4dd'), 0.5), 0, -0.012, 0, r, 0.012);
      tube(k, k.glow('#fff5dd'), 0, -0.016, 0, r * 0.68, 0.006);
    },
  },
  'pendant-light': {
    mount: 'ceiling',
    build(k) {
      const metal = k.paint(k.tint('#3f4a49'), 0.45, 0.25);
      const r = Math.min(k.w, k.d) / 2;
      tube(k, metal, 0, -0.02, 0, 0.045, 0.02);
      rod(k, dark(k), [0, -0.02, 0], [0, -0.78, 0], 0.004);
      tube(k, metal, 0, -0.82, 0, 0.028, 0.05);
      const shade = k.add(new THREE.SphereGeometry(r, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), metal);
      shade.position.y = -0.82 - r * 0.72;
      shade.scale.y = 0.75;
      tube(k, k.glow('#fff1d2'), 0, -0.824 - r * 0.72, 0, r * 0.93, 0.006);
    },
  },
  'track-light': {
    mount: 'ceiling',
    build(k) {
      const metal = k.paint(k.tint('#3c4042'), 0.4, 0.35);
      block(k, metal, 0, -0.03, 0, k.w, 0.03, Math.min(0.036, k.d));
      for (let i = 0; i < 4; i++) {
        const x = k.w * (i / 3 - 0.5) * 0.8;
        rod(k, metal, [x, -0.03, 0], [x, -0.09, 0], 0.007);
        const spot = tube(k, metal, x, -0.18, 0, Math.min(0.035, k.d * 0.35), 0.1);
        spot.rotation.z = (i % 2 ? 1 : -1) * 0.3;
        ball(k, k.glow('#fff1d2'), x + (i % 2 ? 1 : -1) * 0.015, -0.18, 0, 0.022);
      }
    },
  },
  'light-dome': {
    mount: 'ceiling',
    build(k) {
      const r = Math.min(k.w, k.d) / 2;
      const ring = hoop(k, k.paint(k.tint('#d8d5cc'), 0.45), 0, 0, 0, r - 0.03, 0.03);
      ring.rotation.x = Math.PI / 2;
      const dome = k.add(new THREE.SphereGeometry(r - 0.03, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), k.glass());
      dome.scale.y = 0.5;
    },
  },

  // Glass fronts
  'glass-sliding-door': { cut: true, build: (k) => glazing(k, 0, 2.1, 2, true) },
  'glass-sliding-window': { cut: true, build: (k) => glazing(k, 0.9, 1.2, 2, true) },
  'glass-curtain-wall': { cut: true, build: (k) => glazing(k, 0, k.ceiling, Math.max(2, Math.round(k.w / 0.8)), false) },

  // Decoration
  'potted-plant': {
    build(k) {
      const u = Math.min(k.w, k.d) / 0.3;
      const pot = k.paint(k.tint('#b26b4a'), 0.8);
      tube(k, pot, 0, 0, 0, 0.085 * u, 0.24 * u, 0.115 * u);
      tube(k, pot, 0, 0.21 * u, 0, 0.122 * u, 0.04 * u);
      tube(k, k.paint('#4b3a2d', 1), 0, 0.25 * u, 0, 0.108 * u, 0.004 * u);
      const greens = ['#4f7350', '#63895a', '#7c9b62'];
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.39996;
        const lean = 0.02 + (i / 13) * 0.075;
        const height = (0.62 - (i % 5) * 0.06) * u;
        const leaf = k.add(new THREE.ConeGeometry(0.024 * u, height, 8), k.paint(greens[i % 3], 0.7));
        leaf.position.set(Math.cos(angle) * lean * 0.8 * u, 0.24 * u + height / 2, Math.sin(angle) * lean * 0.8 * u);
        leaf.rotation.set(Math.sin(angle) * lean * 1.5, -angle, -Math.cos(angle) * lean * 1.5);
        leaf.scale.x = 0.4;
      }
    },
  },
  'rug-rectangular': {
    mount: 'ground',
    build(k) {
      const edge = Math.min(k.w, k.d) * 0.12;
      block(k, k.paint(k.tint('#a98f7c'), 1), 0, 0, 0, k.w, 0.01, k.d, 0.004);
      block(k, k.paint('#d9cbb8', 1), 0, 0.004, 0, k.w - 2 * edge, 0.008, k.d - 2 * edge, 0.003);
    },
  },
  'rug-round': {
    mount: 'ground',
    build(k) {
      const squash = k.d / k.w;
      tube(k, k.paint(k.tint('#a98f7c'), 1), 0, 0, 0, k.w / 2, 0.01, k.w / 2, squash);
      tube(k, k.paint('#d9cbb8', 1), 0, 0.004, 0, k.w * 0.35, 0.008, k.w * 0.35, squash);
    },
  },
  painting: {
    mount: 'wall',
    at: 1.55,
    build(k) {
      const height = k.w * 0.7;
      const depth = Math.min(k.d, 0.04);
      const z = -k.d / 2 + depth / 2;
      const face = -k.d / 2 + depth;
      block(k, k.paint('#5d4632', 0.6), 0, -height / 2, z, k.w, height, depth, 0.004);
      block(k, k.paint('#efe8da', 0.9), 0, -height / 2 + 0.03, face, k.w - 0.06, height - 0.06, 0.004);
      const w = k.w - 0.18;
      const h = height - 0.18;
      block(k, k.paint(k.tint('#b85c38'), 0.9), -w * 0.18, -h * 0.5, face + 0.002, w * 0.5, h * 0.62, 0.005);
      block(k, k.paint('#2d6a4f', 0.9), w * 0.24, -h * 0.5, face + 0.003, w * 0.42, h * 0.38, 0.005);
      dial(k, k.paint('#d9a94f', 0.9), w * 0.22, h * 0.24, face + 0.003, h * 0.17, 0.005);
    },
  },
  mirror: {
    mount: 'wall',
    at: 1.5,
    build(k) {
      const height = Math.min(1.2, k.w * 1.45);
      const depth = Math.min(k.d, 0.035);
      block(k, k.paint(k.tint('#8a6a48'), 0.6), 0, -height / 2, -k.d / 2 + depth / 2, k.w, height, depth, 0.006);
      block(k, k.paint('#dbe7ea', 0.08, 0.3), 0, -height / 2 + 0.03, -k.d / 2 + depth, k.w - 0.06, height - 0.06, 0.004);
    },
  },
  vase: {
    mount: 'tabletop',
    build(k) {
      const u = Math.min(k.w, k.d) / 0.15;
      const outline = [[0, 0], [0.036, 0], [0.058, 0.05], [0.062, 0.1], [0.044, 0.16], [0.024, 0.2], [0.032, 0.225], [0.026, 0.223], [0.018, 0.2]]
        .map(([x, y]) => new THREE.Vector2(x * u, y * u));
      k.add(new THREE.LatheGeometry(outline, 28), k.paint(k.tint('#6f8f9c'), 0.28));
      const blooms = ['#d98f6c', '#e6c56e', '#e9e0d2'];
      for (let i = 0; i < 5; i++) {
        const angle = i * 2.39996;
        const reach = i ? 0.055 * u : 0;
        const tip: Spot = [Math.cos(angle) * reach, (0.42 - (i % 3) * 0.045) * u, Math.sin(angle) * reach];
        rod(k, k.paint('#5d7a4f', 0.8), [0, 0.19 * u, 0], tip, 0.0025 * u);
        ball(k, k.paint(blooms[i % 3], 0.85), ...tip, 0.018 * u);
      }
    },
  },
  clock: {
    mount: 'wall',
    at: 1.95,
    build(k) {
      const r = Math.min(k.w, 0.6) / 2;
      const back = -k.d / 2;
      dial(k, k.paint(k.tint('#3f4446'), 0.45), 0, 0, back + 0.018, r, 0.036);
      dial(k, k.paint('#f4f1e8', 0.7), 0, 0, back + 0.034, r * 0.9, 0.008);
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6;
        const mark = block(k, dark(k), Math.sin(angle) * r * 0.76, Math.cos(angle) * r * 0.76 - r * 0.05, back + 0.039, r * 0.03, r * 0.1, 0.002);
        mark.rotation.z = -angle;
      }
      rod(k, dark(k), [0, 0, back + 0.042], [-r * 0.36, r * 0.24, back + 0.042], r * 0.022);
      rod(k, dark(k), [0, 0, back + 0.044], [r * 0.52, r * 0.32, back + 0.044], r * 0.014);
    },
  },
  curtain: {
    cut: true,
    build(k) {
      // The symbol is long and thin: the curtain hangs along whichever side is longer.
      const alongZ = k.d >= k.w;
      const length = Math.max(k.w, k.d);
      const thickness = Math.min(k.w, k.d);
      const height = Math.min(2.35, k.ceiling - 0.1);
      const cloth = k.paint(k.tint('#d8cbb8'), 0.95);
      const folds = Math.max(3, Math.round(length / 0.16));
      const sheet = new THREE.Shape();
      const steps = folds * 8;
      const wave = (i: number) => Math.sin((i / 8) * Math.PI * 2) * thickness * 0.28;
      for (let i = 0; i <= steps; i++) sheet[i ? 'lineTo' : 'moveTo']((i / steps - 0.5) * length, wave(i) + 0.006);
      for (let i = steps; i >= 0; i--) sheet.lineTo((i / steps - 0.5) * length, wave(i) - 0.006);
      const geometry = new THREE.ExtrudeGeometry(sheet, { depth: height - 0.06, bevelEnabled: false });
      geometry.rotateX(-Math.PI / 2);
      const panel = k.add(geometry, cloth);
      panel.position.y = 0.03;
      panel.rotation.y = alongZ ? Math.PI / 2 : 0;
      const end = length / 2 - 0.02;
      const at = (t: number): Spot => (alongZ ? [0, height, t] : [t, height, 0]);
      rod(k, k.paint('#6b5a45', 0.5), at(-end), at(end), 0.014);
      for (const side of [-1, 1]) ball(k, k.paint('#6b5a45', 0.5), ...at(side * end), 0.024);
    },
  },

  // Laundry
  washer: frontLoader(true),
  dryer: frontLoader(false),
  'laundry-sink': {
    build(k) {
      const top = 0.87;
      const hole = { x: 0, z: k.d * 0.05, w: k.w * 0.82, d: k.d * 0.7 };
      rim(k, ceramic(k), top - 0.34, 0.34, { x: 0, z: 0, w: k.w, d: k.d }, hole, 0.03);
      block(k, ceramic(k), 0, top - 0.34, 0, k.w - 0.02, 0.03, k.d - 0.02);
      tube(k, steel(k), 0, top - 0.31, hole.z, 0.024, 0.004);
      for (const side of [-1, 1]) block(k, ceramic(k), side * (k.w / 2 - 0.06), 0, 0, 0.06, top - 0.34, k.d * 0.72, 0.015);
      faucet(k, 0, top, -k.d * 0.39, 0.16, k.d * 0.28);
    },
  },
  'ironing-board': {
    build(k) {
      const board = new THREE.Shape();
      board.moveTo(-k.w / 2, -k.d * 0.4);
      board.lineTo(k.w * 0.35, -k.d / 2);
      board.quadraticCurveTo(k.w / 2, 0, k.w * 0.35, k.d / 2);
      board.lineTo(-k.w / 2, k.d * 0.4);
      board.closePath();
      const geometry = new THREE.ExtrudeGeometry(board, { depth: 0.03, bevelEnabled: false, curveSegments: 14 });
      geometry.rotateX(-Math.PI / 2);
      k.add(geometry, k.paint(k.tint('#9fb0b3'), 0.95)).position.y = 0.86;
      for (const z of [-0.09, 0.09]) {
        rod(k, steel(k), [-k.w * 0.34, 0.012, z], [k.w * 0.2, 0.85, z], 0.011);
        rod(k, steel(k), [k.w * 0.28, 0.012, z * 0.7], [-k.w * 0.26, 0.85, z * 0.7], 0.011);
      }
      for (const x of [-k.w * 0.34, k.w * 0.28]) rod(k, steel(k), [x, 0.012, -k.d * 0.36], [x, 0.012, k.d * 0.36], 0.012);
    },
  },
};

/** Heights of the pieces that small things can stand on. */
const TABLETOPS: Record<string, number> = {
  ...Object.fromEntries(['dining-table', 'dining-table-round', 'desk', 'coffee-table'].map((id) => [id, modelAssets[id].height])),
  counter: 0.9, dishwasher: 0.85, washer: 0.85, dryer: 0.85, 'tv-stand': 0.49,
};

const SEATS = new Set(['chair', 'armchair', 'sofa-2seat', 'sofa-3seat', 'bench', 'bed-single', 'bed-double']);

interface Placed {
  id: string; stampId: string; visible: boolean;
  position: { x: number; y: number }; rotation: number; scale: number; width: number; depth: number;
}

/** What a piece stands on: the height of the furniture under it, and whether that is something to sit on. */
export function supportUnder(item: Placed, others: Placed[]): { height: number; seat: boolean } {
  let height = 0;
  let seat = false;
  for (const other of others) {
    if (other.id === item.id || !other.visible || !other.position) continue;
    const top = Object.hasOwn(TABLETOPS, other.stampId) ? TABLETOPS[other.stampId] * other.scale : 0;
    const seats = SEATS.has(other.stampId);
    if (!top && !seats) continue;
    const angle = THREE.MathUtils.degToRad(other.rotation ?? 0);
    const dx = item.position.x - other.position.x;
    const dy = item.position.y - other.position.y;
    const along = Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle));
    const across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle));
    if (along > (other.width * other.scale) / 2 || across > (other.depth * other.scale) / 2) continue;
    height = Math.max(height, top);
    seat ||= seats;
  }
  return { height, seat };
}

import * as THREE from 'three';
import polygonClipping from 'polygon-clipping';
import type { Polygon } from 'polygon-clipping';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { detectRooms, signedArea } from '@/engine/geometry/room-detection';
import { cornerPatches } from '@/engine/geometry/wall-outline';
import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Point } from '@/types/geometry';
import type { Door, FurnitureItem, Window } from '@/types/elements';
import { generateIsometricView } from '@/engine/views/isometric';
import { parseRgbColor, tintOnPaper } from '@/utils/colors';
import { modelAssets } from '@/library/model-assets';
import { furnitureShapes, supportUnder } from './furniture-shapes';
import type { FurnitureShape } from './furniture-shapes';
import { getMaterialPreset, glazingPresets } from '@/types/materials';
import type { GlazingMaterial, MaterialId } from '@/types/materials';
import { loadSurfaceMaps, makeContactTexture, makeSurfaceTexture, surfaceRepeat } from './surface-textures';

import type { WalkStair } from './walk-stairs';
import { wallOpenings } from './wall-openings';
import type { Opening } from './wall-openings';

export const CUTAWAY_HEIGHT = 1.28;

const textureTints: Record<string, string> = {
  brick: '#bd967b', wood: '#c5ae8e', parquet: '#b39a7a', herringbone: '#bfab8d',
  tile: '#ded9ca', ceramic: '#e4dfd7', concrete: '#b9b5ab',
  stone: '#cac1ad', grass: '#919a71', block: '#bab4aa',
};

const loader = new GLTFLoader();
const assetCache = new Map<string, Promise<THREE.Group>>();
function loadAsset(file: string): Promise<THREE.Group> {
  const cached = assetCache.get(file);
  if (cached) return cached;

  const pending = loader.loadAsync(import.meta.env.BASE_URL + 'models/' + file + '.glb').then((gltf) => {
    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    gltf.scene.position.set(-center.x, -bounds.min.y, -center.z);
    const normalized = new THREE.Group();
    normalized.add(gltf.scene);
    normalized.scale.set(1 / size.x, 1 / size.y, 1 / size.z);
    const model = new THREE.Group();
    model.add(normalized);
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true;
    });
    return model;
  }).catch((error: unknown) => {
    assetCache.delete(file);
    throw error;
  });
  assetCache.set(file, pending);
  return pending;
}

function color(value: string): THREE.Color {
  const [r, g, b] = parseRgbColor(value);
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

function mark(group: THREE.Object3D, id: string): void {
  group.userData.elementId = id;
}

interface WalkScene {
  doorOpen: (door: Door) => boolean;
  stairs: WalkStair[];
  stairMeshes?: boolean;
}

function floorShapes(points: Point[], cuts: Point[][], sign: number): THREE.Shape[] {
  const toRing = (ring: Point[]): Polygon => [ring.map(({ x, y }) => [x, y])];
  const polygons = cuts.length ? polygonClipping.difference(toRing(points), ...cuts.map(toRing)) : [toRing(points)];
  return polygons.map(([outer, ...holes]) => {
    const path = (ring: number[][]) => ring.map(([x, y]) => new THREE.Vector2(x, y * sign));
    const shape = new THREE.Shape(path(outer));
    shape.holes = holes.map((hole) => new THREE.Path(path(hole)));
    return shape;
  });
}

export function buildWebGLPlan(plan: PlanModel, redraw: () => void, walkthrough?: WalkScene) {
  const group = new THREE.Group();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const textures = new Map<string, THREE.Texture | null>();
  const architecture: THREE.Material[] = [];
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), CUTAWAY_HEIGHT);
  const wallCaps: THREE.Mesh[] = [];
  let active = true;

  function surface(base: string, pattern = 'solid', cuttable = false, finish?: MaterialId): THREE.MeshStandardMaterial {
    const key = [base, pattern, cuttable, finish].join('/');
    const cached = materials.get(key);
    if (cached) return cached;
    const preset = getMaterialPreset(finish);
    const texture = preset?.texture ?? pattern;
    const maps = loadSurfaceMaps(texture);
    if (!maps && !textures.has(texture)) textures.set(texture, makeSurfaceTexture(texture));
    const materialColor = color(preset?.color ?? base);
    if (!preset && textureTints[texture]) materialColor.lerp(color(textureTints[texture]), 0.32);
    const material = new THREE.MeshStandardMaterial({
      color: materialColor,
      map: textures.get(texture) ?? null,
      roughness: preset?.roughness ?? 0.87,
      metalness: preset?.metalness ?? 0,
    });
    material.userData.uvScale = texture === 'solid' ? null : surfaceRepeat(texture);
    if (maps) {
      void maps.then((images) => {
        if (!active) return;
        material.map = images.color;
        material.normalMap = images.normal;
        material.normalScale.setScalar(images.relief);
        // Keep the photographed finish's hue while allowing the selected wood tone.
        material.color.lerp(new THREE.Color(1, 1, 1), finish === 'walnut' ? 0.05 : 0.64);
        material.needsUpdate = true;
        redraw();
      }).catch(() => {
        // The solid finish remains visible if the local texture is unavailable.
      });
    }
    if (cuttable) {
      material.clipShadows = true;
      architecture.push(material);
    }
    materials.set(key, material);
    return material;
  }

  function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]): THREE.Mesh {
    geometries.add(geometry);
    const object = new THREE.Mesh(geometry, material);
    object.castShadow = object.receiveShadow = true;
    parent.add(object);
    return object;
  }

  function box(
    parent: THREE.Object3D, material: THREE.MeshStandardMaterial,
    x: number, y: number, z: number, width: number, height: number, depth: number,
  ): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    const tile = material.userData.uvScale as number | null;
    if (tile) {
      const pos = geometry.attributes.position;
      const normal = geometry.attributes.normal;
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i,
          (Math.abs(normal.getX(i)) > 0.5 ? pos.getZ(i) + z : pos.getX(i) + x) * tile,
          (Math.abs(normal.getY(i)) > 0.5 ? pos.getZ(i) + z : pos.getY(i) + y) * tile,
        );
      }
    }
    const object = mesh(parent, geometry, material);
    object.position.set(x, y, z);
    return object;
  }

  const hardware = surface('#746756', 'solid', true, 'paintedSteel');
  const contactTexture = makeContactTexture();
  const contact = new THREE.MeshBasicMaterial({
    map: contactTexture, color: '#47392d', transparent: true, opacity: 0.31, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const contactPlane = new THREE.PlaneGeometry(1, 1);
  geometries.add(contactPlane);

  function glaze(value: GlazingMaterial | undefined) {
    const id = value && Object.hasOwn(glazingPresets, value) ? value : 'clear';
    const key = 'glazing/' + id;
    const existing = materials.get(key);
    if (existing) return existing;
    const preset = glazingPresets[id];
    const glass = new THREE.MeshPhysicalMaterial({
      color: preset.color,
      transparent: true,
      opacity: preset.opacity,
      roughness: preset.roughness,
      clearcoat: id === 'frosted' ? 0.1 : 0.46,
      clearcoatRoughness: preset.roughness,
      depthWrite: false,
      side: THREE.DoubleSide,
      clipShadows: true,
    });
    architecture.push(glass);
    materials.set(key, glass);
    return glass;
  }

  function addWindow(opening: Opening, parent: THREE.Object3D, wallDepth: number) {
    const window = opening.element as Window;
    const frame = surface('#63594d', 'solid', true, window.material);
    const gasket = surface('#34393a', 'solid', true);
    const width = opening.end - opening.start;
    const height = opening.top - opening.bottom;
    const midX = (opening.start + opening.end) / 2;
    const midY = (opening.bottom + opening.top) / 2;
    const strip = Math.min(0.055, width / 5, height / 5);
    const depth = Math.min(0.13, wallDepth);
    box(parent, frame, midX, opening.bottom + strip / 2, 0, width, strip, depth);
    box(parent, frame, midX, opening.top - strip / 2, 0, width, strip, depth);
    for (const x of [opening.start + strip / 2, opening.end - strip / 2]) {
      box(parent, frame, x, midY, 0, strip, height - 2 * strip, depth);
    }
    const style = window.windowStyle;
    if (style === 'double' || style === 'sliding' || style === 'casement') {
      box(parent, frame, midX, midY, 0, strip * 0.75, height - 2 * strip, depth);
    }
    if (style === 'awning') box(parent, frame, midX, midY, 0, width - 2 * strip, strip * 0.75, depth);
    const innerW = width - 2 * strip;
    const innerH = height - 2 * strip;
    const seal = Math.min(0.007, strip / 3);
    for (const x of [midX - innerW / 2 + seal / 2, midX + innerW / 2 - seal / 2]) {
      box(parent, gasket, x, midY, 0, seal, innerH, seal);
    }
    const pane = mesh(parent, new THREE.PlaneGeometry(innerW, innerH), glaze(window.glazing));
    pane.position.set(midX, midY, 0);
    pane.castShadow = false;
    box(parent, surface('#e6ded0', 'solid', true), midX, opening.bottom + 0.012, 0, width, 0.024, wallDepth + 0.06);
  }

  function addDoor(opening: Opening, parent: THREE.Object3D, wallDepth: number) {
    const door = opening.element as Door;
    const frame = surface('#63594d', 'solid', true, door.material);
    const doorWood = surface('#b39776', 'wood', true, door.material);
    const width = opening.end - opening.start;
    const height = opening.top - opening.bottom;
    const mid = (opening.start + opening.end) / 2;
    const strip = Math.min(0.045, width / 8, height / 8);
    const frameDepth = Math.min(wallDepth, 0.17);
    for (const x of [opening.start + strip / 2, opening.end - strip / 2]) {
      box(parent, frame, x, height / 2, 0, strip, height, frameDepth);
    }
    box(parent, frame, mid, height - strip / 2, 0, width, strip, frameDepth);
    const leafHeight = Math.max(0.001, height - strip - 0.015);
    const openingSide = ((door.swing === 'right') !== Boolean(door.flipSide)) ? 1 : -1;
    const style = door.doorStyle ?? 'single';
    const open = walkthrough?.doorOpen(door);

    function leaf(hingeX: number, width: number, direction: number, angle: number, sideOffset = 0) {
      const pivot = new THREE.Group();
      pivot.position.set(hingeX, 0, sideOffset);
      pivot.rotation.y = -angle * direction;
      parent.add(pivot);
      box(pivot, doorWood, direction * width / 2, 0.015 + leafHeight / 2, 0, width, leafHeight, 0.038);
      const latchX = direction * Math.max(0, width - 0.07);
      for (const face of [-1, 1]) {
        box(pivot, hardware, latchX, Math.min(1.02, leafHeight * 0.54), face * 0.036, 0.072, 0.018, 0.035);
      }
    }

    const clear = width - 2 * strip;
    if (style === 'sliding' || style === 'pocket') {
      const left = door.hinge !== 'end';
      const slide = (left ? -1 : 1) * clear * (open === undefined ? 0.55 : Number(open));
      leaf(opening.start + strip + slide, clear, 1, 0, openingSide * (wallDepth / 2 + 0.025));
    } else if (style === 'revolving') {
      for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) leaf(mid, clear / 2, 1, angle);
    } else {
      const openingAngle = open !== undefined ? 90 * Number(open) : Math.min(175, Math.max(0, door.openAngle ?? 90));
      const angle = THREE.MathUtils.degToRad(openingAngle) * openingSide;
      if (style === 'double' || style === 'folding') {
        leaf(opening.start + strip, clear / 2, 1, angle);
        leaf(opening.end - strip, clear / 2, -1, style === 'folding' ? -angle : angle);
      } else {
        const left = door.hinge !== 'end';
        leaf(left ? opening.start + strip : opening.end - strip, clear, left ? 1 : -1, angle);
      }
    }
  }

  const allOpenings = [...plan.doors, ...plan.windows];
  for (const wall of plan.walls) {
    if (!wall.visible) continue;
    const dx = wall.end.x - wall.start.x;
    const dz = wall.end.y - wall.start.y;
    const length = Math.hypot(dx, dz);
    const { height, thickness } = wall;
    if (length < 0.001 || height <= 0 || thickness <= 0) continue;
    const origin = new THREE.Group();
    origin.position.set(wall.start.x, 0, wall.start.y);
    origin.rotation.y = -Math.atan2(dz, dx);
    group.add(origin);

    const solid = new THREE.Group();
    mark(solid, wall.id);
    origin.add(solid);
    const material = surface(wall.fillColor ?? '#d3d3d3', wall.fillPattern, true, wall.material);
    function wallSegment(mid: number, width: number, bottom: number, top: number) {
      box(solid, material, mid, (bottom + top) / 2, 0, width, top - bottom, thickness);
      if (bottom < CUTAWAY_HEIGHT && top > CUTAWAY_HEIGHT) {
        const cap = box(solid, surface(wall.fillColor ?? '#d3d3d3', 'solid', false, wall.material), mid, CUTAWAY_HEIGHT - 0.0015, 0, width, 0.003, thickness);
        cap.visible = false;
        cap.castShadow = false;
        wallCaps.push(cap);
      }
    }
    const openings = wallOpenings(wall, length, height, allOpenings);
    const stops = [...new Set([0, length, ...openings.flatMap((opening) => [opening.start, opening.end])])].sort((a, b) => a - b);
    for (let i = 1; i < stops.length; i++) {
      const start = stops[i - 1];
      const end = stops[i];
      const mid = (start + end) / 2;
      const openingsAtMid = openings.filter((opening) => opening.start < mid && opening.end > mid)
        .sort((a, b) => a.bottom - b.bottom);
      let y = 0;
      for (const opening of openingsAtMid) {
        if (opening.bottom > y) wallSegment(mid, end - start, y, opening.bottom);
        y = Math.max(y, opening.top);
      }
      if (height > y) wallSegment(mid, end - start, y, height);
    }

    for (const opening of openings) {
      const item = new THREE.Group();
      mark(item, opening.element.id);
      origin.add(item);
      if (opening.element.type === 'window') addWindow(opening, item, thickness);
      else addDoor(opening, item, thickness);
    }
  }

  // Wall boxes stop at the corner point, which leaves a notch on the outside of every bend.
  const standing = plan.walls.filter((wall) => wall.visible && wall.height > 0 && wall.thickness > 0);
  for (const [index, patches] of cornerPatches(standing)) {
    const wall = standing[index];
    for (const patch of patches) {
      // The pieces on the inside of a bend are already covered by the walls.
      if (signedArea(patch) <= 1e-6) continue;
      const shape = new THREE.Shape(patch.map(({ x, y }) => new THREE.Vector2(x, -y)));
      const post = (bottom: number, top: number, material: THREE.MeshStandardMaterial) => {
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false });
        const tile = material.userData.uvScale as number | null;
        const uv = geometry.attributes.uv;
        if (tile) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tile, uv.getY(i) * tile);
        const object = mesh(group, geometry, material);
        object.rotation.x = -Math.PI / 2;
        object.position.y = bottom;
        mark(object, wall.id);
        return object;
      };
      post(0, wall.height, surface(wall.fillColor ?? '#d3d3d3', wall.fillPattern, true, wall.material));
      if (wall.height > CUTAWAY_HEIGHT) {
        const cap = post(CUTAWAY_HEIGHT - 0.003, CUTAWAY_HEIGHT, surface(wall.fillColor ?? '#d3d3d3', 'solid', false, wall.material));
        cap.visible = false;
        cap.castShadow = false;
        wallCaps.push(cap);
      }
    }
  }

  const floorCuts = walkthrough?.stairs.filter((link) => link.upper.floor.id === plan.floor.id).map((link) => link.outline) ?? [];
  const ceilingCuts = walkthrough?.stairs.filter((link) => link.lower.floor.id === plan.floor.id).map((link) => link.outline) ?? [];
  if (walkthrough) {
    const walls = plan.walls.filter((wall) => wall.visible && wall.height > 0);
    const heights = new Map(walls.map((wall) => [wall.id, wall.height]));
    const plaster = surface('#f2ebe1');
    plaster.emissive.set('#cec5b8');
    plaster.emissiveIntensity = 0.62;
    for (const room of detectRooms(walls)) {
      const height = Math.min(plan.floor.height || 3, ...room.wallIds.map((id) => heights.get(id) ?? Infinity));
      const shapes = floorShapes(room.polygon, ceilingCuts, 1);
      if (!shapes.length) continue;
      const ceiling = mesh(group, new THREE.ShapeGeometry(shapes), plaster);
      ceiling.position.y = height;
      ceiling.rotation.x = Math.PI / 2;
      ceiling.castShadow = false;
    }
  }

  for (const room of plan.rooms) {
    if (!room.visible || room.polygon.length < 3) continue;
    const shapes = floorShapes(room.polygon, floorCuts, -1);
    if (!shapes.length) continue;
    const geometry = new THREE.ShapeGeometry(shapes);
    const material = surface(tintOnPaper(room.color), room.fillPattern, false, room.material ?? plan.floor.material);
    const tile = material.userData.uvScale as number | null;
    if (tile) {
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tile, uv.getY(i) * tile);
    }
    const floor = mesh(group, geometry, material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.006;
    floor.castShadow = false;
    mark(floor, room.id);
  }

  const linkedIds = new Set(walkthrough?.stairs.flatMap((link) => link.sourceIds));
  const sideFinish = surface('#aa967b');
  const treadFinish = surface('#c9b392', 'wood');
  for (const link of walkthrough?.stairMeshes === false ? [] : walkthrough?.stairs ?? []) {
    const base = link.upper.floor.id === plan.floor.id ? -link.height : 0;
    for (const tread of link.treads) {
      const shape = new THREE.Shape(tread.outline.map((p) => new THREE.Vector2(p.x, -p.y)));
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: tread.rise, bevelEnabled: false });
      const item = mesh(group, geometry, [treadFinish, sideFinish]);
      item.rotation.x = -Math.PI / 2;
      item.position.y = base + tread.elevation - tread.rise - 0.003;
    }
  }

  for (const stair of plan.stairs) {
    if (!stair.visible || linkedIds.has(stair.id)) continue;
    const sides = surface('#a18e77');
    const tops = surface('#c0af92', 'wood');
    sides.side = tops.side = THREE.DoubleSide;
    const positions: [number[], number[]] = [[], []];
    const stairFaces = generateIsometricView([], [], [], [], plan.floor.height, 0, [], 30, [stair]);
    for (const face of stairFaces) {
      const points = face.worldPoints;
      if (!points) continue;
      const target = face.type === 'stair-riser' ? positions[0] : positions[1];
      for (let i = 1; i < points.length - 1; i++) {
        for (const point of [points[0], points[i], points[i + 1]]) target.push(point.x, point.z, point.y);
      }
    }
    for (const [index, vertices] of positions.entries()) {
      if (!vertices.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(vertices.flatMap((value, i) =>
        i % 3 === 0 ? [value, vertices[i + 2]] : []), 2));
      geometry.computeVertexNormals();
      mark(mesh(group, geometry, index ? tops : sides), stair.id);
    }
  }

  /** A plain finish for furniture parts. `cut` parts are sliced with the walls in the cutaway view. */
  function paint(base: string, roughness: number, metalness: number, cut: boolean, lit = false): THREE.MeshStandardMaterial {
    const key = ['paint', base, roughness, metalness, cut, lit].join('/');
    const cached = materials.get(key);
    if (cached) return cached;
    const material = new THREE.MeshStandardMaterial({ color: color(base), roughness, metalness });
    if (lit) {
      material.emissive.copy(material.color);
      material.emissiveIntensity = 0.55;
    }
    if (cut) {
      material.clipShadows = true;
      architecture.push(material);
    }
    materials.set(key, material);
    return material;
  }

  function addShape(item: FurnitureItem, shape: FurnitureShape, holder: THREE.Group) {
    const part = new THREE.Group();
    const { mount } = shape;
    const under = supportUnder(item, plan.furniture);
    const ceiling = plan.floor.height;
    part.scale.set(item.flipped ? -item.scale : item.scale, item.scale, item.scale);
    part.position.y = -holder.position.y + (mount === 'ceiling' ? ceiling
      : mount === 'wall' ? shape.at ?? 1.5
        : mount === 'tabletop' && under.height ? under.height + 0.004 : holder.position.y);
    holder.add(part);
    // Whatever hangs above the cut would float in the air once the walls are cut.
    const cut = Boolean(shape.cut) || mount === 'ceiling' || mount === 'wall';
    shape.build({
      w: item.width,
      d: item.depth,
      ceiling: ceiling / item.scale,
      seated: under.seat,
      tint: (usual) => item.color ?? usual,
      paint: (base, roughness = 0.8, metalness = 0) => paint(base, roughness, metalness, cut),
      glow: (base) => paint(base, 0.6, 0, cut, true),
      glass: () => glaze('clear'),
      add: (geometry, material) => mesh(part, geometry, material),
    });
  }

  function addFurniture(item: FurnitureItem) {
    if (!item.visible || !item.position) return;
    const width = item.width * item.scale;
    const depth = item.depth * item.scale;
    if (!(width > 0 && depth > 0)) return;
    const model = Object.hasOwn(modelAssets, item.stampId) ? modelAssets[item.stampId] : undefined;
    const height = (model?.height ?? Math.min(0.85, Math.max(0.25, depth))) * item.scale;
    const holder = new THREE.Group();
    holder.position.set(item.position.x, 0.012, item.position.y);
    holder.rotation.y = -THREE.MathUtils.degToRad(item.rotation ?? 0);
    mark(holder, item.id);
    group.add(holder);

    const shape = !model && Object.hasOwn(furnitureShapes, item.stampId) ? furnitureShapes[item.stampId] : undefined;
    if (contactTexture && !shape?.mount) {
      const shadow = new THREE.Mesh(contactPlane, contact);
      shadow.position.set(0, -0.003, 0);
      shadow.rotation.x = -Math.PI / 2;
      const landscape = item.stampId.startsWith('tree');
      const footprint = landscape ? 0.6 : 1.16;
      shadow.scale.set(width * footprint, depth * footprint, 1);
      shadow.raycast = () => {};
      holder.add(shadow);
    }

    if (shape) {
      addShape(item, shape, holder);
      return;
    }

    const fallback = box(holder, surface(item.color ?? '#b5a58c'), 0, height / 2, 0, width, height, depth);
    if (model) {
      void loadAsset(model.file).then((asset) => {
        if (!active) return;
        const instance = asset.clone();
        instance.scale.set(item.flipped ? -width : width, height, depth);
        holder.remove(fallback);
        geometries.delete(fallback.geometry);
        fallback.geometry.dispose();
        if (item.color) {
          const tint = color(item.color);
          instance.traverse((object) => {
            if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial &&
                (model.group !== 'vehicles' || object.name.startsWith('body-paint'))) {
              const base = object.material as THREE.MeshStandardMaterial;
              const key = base.uuid + '/' + item.color;
              let variant = materials.get(key);
              if (!variant) {
                variant = base.clone();
                variant.color.lerp(tint, 0.7);
                materials.set(key, variant);
              }
              object.material = variant;
            }
          });
        }
        holder.add(instance);
        redraw();
      }).catch(() => {
        // Leave the footprint-sized placeholder in the scene if this asset is unavailable.
      });
    }
  }

  plan.furniture.forEach(addFurniture);

  if (walkthrough?.stairs.length) {
    const bounds = new THREE.Box3().setFromObject(group);
    for (const link of walkthrough.stairs) {
      const landing = link.lower.floor.id === plan.floor.id ? link.path[0] : link.path[link.path.length - 1];
      for (const { x, y } of [...link.outline, landing]) bounds.expandByPoint(new THREE.Vector3(x, 0, y));
    }
    const border = Math.max(0.42, bounds.getSize(new THREE.Vector3()).length() * 0.075);
    const { min, max } = bounds;
    const base = [
      { x: min.x - border, y: min.z - border }, { x: max.x + border, y: min.z - border },
      { x: max.x + border, y: max.z + border }, { x: min.x - border, y: max.z + border },
    ];
    const slab = mesh(group, new THREE.ShapeGeometry(floorShapes(base, floorCuts, -1)), surface('#d9d0bc'));
    slab.rotation.x = -Math.PI / 2;
    slab.castShadow = false;
  }

  return {
    group,
    setCutaway(enabled: boolean) {
      wallCaps.forEach((cap) => { cap.visible = enabled; });
      for (const material of architecture) {
        material.clippingPlanes = enabled ? [clip] : null;
        material.needsUpdate = true;
      }
    },
    dispose() {
      active = false;
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture?.dispose());
      contact.dispose();
      contactTexture?.dispose();
    },
  };
}

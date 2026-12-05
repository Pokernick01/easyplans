import { mkdir, writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// GLTFExporter serializes a Blob through the browser FileReader interface.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend();
    });
  }
};

const folder = new URL('../public/models/', import.meta.url);
await mkdir(folder, { recursive: true });

const material = (color, roughness = 0.82, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const oak = material('#a17a54');
const darkWood = material('#654730');
const sand = material('#c7a788');
const cushion = material('#d7bba0');
const linen = material('#eee7d7');
const sage = material('#779187');
const ceramic = material('#e8e8df', 0.26);
const steel = material('#a7aaa9', 0.27, 0.7);

function shape(group, geometry, surface, x, y, z) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function box(group, surface, x, y, z, width, height, depth) {
  return shape(group, new THREE.BoxGeometry(width, height, depth), surface, x, y, z);
}

function cylinder(group, surface, x, y, z, top, bottom, height, sides = 16) {
  return shape(group, new THREE.CylinderGeometry(top, bottom, height, sides), surface, x, y, z);
}

function upholstered(group, surface, x, y, z, width, height, depth) {
  const radius = Math.min(0.045, height * 0.3, width * 0.2);
  const ww = width / 2;
  const hh = height / 2;
  const outline = new THREE.Shape();
  outline.moveTo(-ww + radius, -hh);
  outline.lineTo(ww - radius, -hh);
  outline.quadraticCurveTo(ww, -hh, ww, -hh + radius);
  outline.lineTo(ww, hh - radius);
  outline.quadraticCurveTo(ww, hh, ww - radius, hh);
  outline.lineTo(-ww + radius, hh);
  outline.quadraticCurveTo(-ww, hh, -ww, hh - radius);
  outline.lineTo(-ww, -hh + radius);
  outline.quadraticCurveTo(-ww, -hh, -ww + radius, -hh);
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: depth - radius, bevelEnabled: true, bevelSize: radius * 0.45,
    bevelThickness: radius / 2, bevelSegments: 2, curveSegments: 4, steps: 1,
  });
  geometry.translate(0, 0, -(depth - radius) / 2);
  return shape(group, geometry, surface, x, y, z);
}

function legs(group, width, depth, height, radius, surface = oak) {
  for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) {
    cylinder(group, surface, x, height / 2, z, radius, radius * 0.74, height, 10);
  }
}

const chair = new THREE.Group();
legs(chair, 0.37, 0.38, 0.44, 0.026);
upholstered(chair, sage, 0, 0.45, 0.021, 0.47, 0.065, 0.445);
for (const x of [-0.172, 0.172]) box(chair, oak, x, 0.655, -0.205, 0.034, 0.44, 0.04);
upholstered(chair, sage, 0, 0.80, -0.198, 0.465, 0.16, 0.055);

const table = new THREE.Group();
legs(table, 1.30, 0.62, 0.72, 0.038);
box(table, darkWood, 0, 0.70, 0, 1.40, 0.095, 0.69);
upholstered(table, oak, 0, 0.758, 0, 1.60, 0.05, 0.9);
for (const z of [-0.22, 0, 0.22]) box(table, material('#926b47'), 0, 0.784, z, 1.52, 0.0008, 0.002);

const sofa = new THREE.Group();
legs(sofa, 1.33, 0.64, 0.16, 0.035, darkWood);
upholstered(sofa, sand, 0, 0.28, 0, 1.64, 0.26, 0.81);
upholstered(sofa, sand, 0, 0.58, -0.33, 1.64, 0.46, 0.18);
for (const x of [-0.733, 0.733]) upholstered(sofa, sand, x, 0.49, 0.015, 0.16, 0.33, 0.79);
for (const x of [-0.319, 0.319]) {
  upholstered(sofa, cushion, x, 0.435, 0.079, 0.61, 0.12, 0.59);
  const back = upholstered(sofa, cushion, x, 0.65, -0.229, 0.61, 0.345, 0.14);
  back.rotation.x = 0.10;
}
const throwPillow = upholstered(sofa, sage, -0.43, 0.58, -0.025, 0.27, 0.26, 0.115);
throwPillow.rotation.z = -0.23;

const bed = new THREE.Group();
legs(bed, 1.29, 1.84, 0.21, 0.034);
upholstered(bed, oak, 0, 0.23, 0, 1.54, 0.24, 2.02);
upholstered(bed, darkWood, 0, 0.54, -0.979, 1.55, 0.81, 0.085);
upholstered(bed, linen, 0, 0.423, 0, 1.50, 0.22, 1.95);
upholstered(bed, sage, 0, 0.54, 0.242, 1.52, 0.07, 1.45);
for (const x of [-0.37, 0.37]) upholstered(bed, linen, x, 0.559, -0.63, 0.60, 0.12, 0.38);
upholstered(bed, sand, 0, 0.575, 0.68, 1.56, 0.038, 0.40);

const toilet = new THREE.Group();
const base = cylinder(toilet, ceramic, 0, 0.14, 0.118, 0.131, 0.157, 0.28);
base.scale.z = 1.28;
upholstered(toilet, ceramic, 0, 0.527, -0.226, 0.36, 0.40, 0.18);
const bowl = shape(toilet, new THREE.SphereGeometry(0.177, 20, 12), ceramic, 0, 0.339, 0.094);
bowl.scale.set(1.04, 0.48, 1.38);
const seat = shape(toilet, new THREE.TorusGeometry(0.141, 0.032, 10, 24), ceramic, 0, 0.411, 0.094);
seat.rotation.x = Math.PI / 2;
seat.scale.y = 1.42;
const basin = cylinder(toilet, material('#b8cec9', 0.22), 0, 0.395, 0.095, 0.117, 0.117, 0.012, 24);
basin.scale.z = 1.42;
cylinder(toilet, steel, 0.102, 0.738, -0.22, 0.022, 0.022, 0.012);

const sink = new THREE.Group();
box(sink, oak, 0, 0.36, 0.016, 0.56, 0.68, 0.48);
upholstered(sink, ceramic, 0, 0.74, 0, 0.61, 0.11, 0.53);
box(sink, darkWood, 0, 0.42, 0.257, 0.30, 0.014, 0.019);
const inset = cylinder(sink, material('#bbc8c5', 0.24), 0, 0.797, 0.025, 0.162, 0.162, 0.009, 24);
inset.scale.z = 0.87;
cylinder(sink, steel, 0, 0.87, -0.167, 0.022, 0.028, 0.16);
box(sink, steel, 0, 0.943, -0.118, 0.043, 0.037, 0.115);

const oakTree = new THREE.Group();
const bark = material('#675043');
const leaves = ['#547450', '#668450', '#758f56', '#536c48', '#849763'].map((color) => material(color));
cylinder(oakTree, bark, 0, 0.92, 0, 0.078, 0.145, 1.84, 11);
for (const [x, y, z, radius] of [
  [0, 2.25, 0, 0.79], [-0.62, 1.99, -0.12, 0.51], [0.61, 2.05, -0.13, 0.54],
  [-0.36, 2.38, -0.57, 0.46], [0.41, 2.54, 0.29, 0.55], [-0.28, 2.30, 0.56, 0.49],
  [0.18, 2.95, -0.09, 0.50], [-0.27, 2.74, 0.13, 0.44], [0.65, 2.28, 0.46, 0.33],
  [-0.53, 2.48, 0.38, 0.34], [0.26, 2.27, -0.62, 0.40], [0.02, 1.89, 0.65, 0.32],
]) {
  const index = oakTree.children.length - 1;
  const branch = new THREE.Vector3(x, y - 1.08, z);
  const stem = cylinder(oakTree, bark, x / 2, 1.08 + branch.y / 2, z / 2, 0.031, 0.069, branch.length(), 8);
  stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), branch.normalize());
  const crown = shape(oakTree, new THREE.IcosahedronGeometry(radius, 1), leaves[(index / 2) % leaves.length], x, y, z);
  crown.rotation.set(0.27 * index, 0.65 * index, 0.13 * index);
  crown.scale.set(1.16, 0.99, 1.08);
}


function rounded(group, surface, x, y, z, width, height, depth, radius = 0.035) {
  return shape(group, mergeVertices(new RoundedBoxGeometry(width, height, depth, 2, radius)), surface, x, y, z);
}

const armchair = new THREE.Group();
legs(armchair, 0.66, 0.64, 0.22, 0.03, darkWood);
rounded(armchair, sage, 0, 0.32, 0, 0.84, 0.24, 0.83, 0.065);
rounded(armchair, sage, 0, 0.62, -0.329, 0.84, 0.49, 0.18, 0.074);
rounded(armchair, material('#a2aca0'), 0, 0.475, 0.043, 0.56, 0.105, 0.6, 0.041);
for (const x of [-0.35, 0.35]) {
  rounded(armchair, sage, x, 0.52, 0.015, 0.15, 0.25, 0.79, 0.063);
}

const desk = new THREE.Group();
rounded(desk, oak, 0, 0.748, 0, 1.45, 0.055, 0.68, 0.014);
for (const z of [-0.263, 0.263]) {
  box(desk, darkWood, -0.625, 0.355, z, 0.052, 0.71, 0.048);
}
box(desk, oak, 0.46, 0.388, -0.026, 0.414, 0.65, 0.59);
for (const y of [0.23, 0.42, 0.61]) {
  rounded(desk, oak, 0.46, y, 0.286, 0.40, 0.172, 0.028, 0.012);
  rounded(desk, steel, 0.46, y, 0.309, 0.12, 0.013, 0.014, 0.005);
}
box(desk, darkWood, -0.18, 0.625, -0.28, 0.82, 0.178, 0.035);

const coffeeTable = new THREE.Group();
legs(coffeeTable, 0.77, 0.43, 0.385, 0.04, darkWood);
rounded(coffeeTable, oak, 0, 0.41, 0, 1.09, 0.065, 0.63, 0.03);
rounded(coffeeTable, oak, 0, 0.13, 0, 0.86, 0.039, 0.49, 0.014);

const roundTable = new THREE.Group();
cylinder(roundTable, oak, 0, 0.754, 0, 0.624, 0.64, 0.057, 40);
cylinder(roundTable, darkWood, 0, 0.365, 0, 0.104, 0.18, 0.71, 24);
cylinder(roundTable, darkWood, 0, 0.045, 0, 0.34, 0.40, 0.09, 32);

const bookshelf = new THREE.Group();
for (const x of [-0.461, 0.461]) box(bookshelf, oak, x, 0.9, 0, 0.038, 1.80, 0.337);
box(bookshelf, darkWood, 0, 0.909, -0.158, 0.88, 1.72, 0.021);
const bookCloth = [sage, linen, material('#9f5543'), material('#556e7c')];
for (const [i, y] of [0.066, 0.505, 0.936, 1.363, 1.783].entries()) {
  box(bookshelf, oak, 0, y, 0, 0.9, 0.033, 0.337);
  if (i === 4) continue;
  for (let book = 0; book < 5; book++) {
    const height = 0.20 + (book * 7 % 5) * 0.025;
    const x = (i % 2 === 0 ? -0.386 : -0.09) + book * 0.09;
    box(bookshelf, bookCloth[(book + i) % 4], x, y + height / 2 + 0.017, 0.047, 0.072, height, 0.192);
    box(bookshelf, linen, x, y + height / 2 + 0.017, 0.144, 0.053, height - 0.022, 0.012);
  }
}

const bench = new THREE.Group();
const castIron = material('#353b38', 0.53, 0.45);
for (const x of [-0.58, 0.58]) {
  for (const z of [-0.18, 0.18]) box(bench, castIron, x, 0.23, z, 0.064, 0.46, 0.067);
  box(bench, castIron, x, 0.641, -0.221, 0.039, 0.38, 0.046);
}
for (let i = 0; i < 5; i++) rounded(bench, oak, 0, 0.46, -0.185 + i * 0.092, 1.51, 0.042, 0.075, 0.011);
for (const y of [0.57, 0.69, 0.81]) rounded(bench, oak, 0, y, -0.221, 1.51, 0.093, 0.043, 0.012);

const lamp = new THREE.Group();
cylinder(lamp, darkWood, 0, 0.025, 0, 0.165, 0.175, 0.05, 24);
cylinder(lamp, steel, 0, 0.69, 0, 0.016, 0.021, 1.32, 12);
const shadeFabric = material('#d7c2a1', 0.88);
shadeFabric.side = THREE.DoubleSide;
shape(lamp, new THREE.CylinderGeometry(0.119, 0.224, 0.29, 30, 1, true), shadeFabric, 0, 1.39, 0);
cylinder(lamp, material('#f5e4c6'), 0, 1.29, 0, 0.165, 0.17, 0.009, 24);

const tires = material('#202326', 0.84);
const carGlass = material('#182933', 0.14, 0.54);
const headlight = new THREE.MeshStandardMaterial({
  color: '#edf1e9', roughness: 0.19, metalness: 0.36, emissive: '#73818a', emissiveIntensity: 0.17,
});
const tailLight = material('#9d2629', 0.18, 0.15);
const rim = material('#b3b7b9', 0.31, 0.73);

function makeCar({ type, color, length, width, axle, roof }) {
  const group = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.27, metalness: 0.28, clearcoat: 0.75, clearcoatRoughness: 0.18 });
  const bodyWidth = width - 0.10;
  const radius = type === 'sedan' ? 0.315 : 0.365;
  const hood = type === 'sedan' ? 0.88 : 1.04;
  const start = -length / 2;
  const end = length / 2;
  const belt = hood - 0.02;
  const skirt = radius * 0.67;
  const profile = new THREE.Shape();
  profile.moveTo(start, skirt + 0.05);
  profile.quadraticCurveTo(start - 0.015, hood - 0.16, start + 0.25, hood);
  profile.lineTo(end - 0.22, belt);
  profile.quadraticCurveTo(end, belt - 0.01, end, skirt + 0.065);
  profile.lineTo(axle + radius + 0.065, skirt);
  for (const [i, x] of [axle, -axle].entries()) {
    const arch = radius + 0.065;
    profile.bezierCurveTo(x + arch, skirt + arch * 1.4, x - arch, skirt + arch * 1.4, x - arch, skirt);
    if (i === 0) profile.lineTo(-axle + arch, skirt);
  }
  profile.lineTo(start, skirt + 0.05);
  const shell = new THREE.ExtrudeGeometry(profile, {
    depth: bodyWidth - 0.12, bevelEnabled: true, bevelSize: 0.055, bevelThickness: 0.06,
    bevelSegments: 3, curveSegments: 8, steps: 1,
  });
  shell.translate(0, 0, -(bodyWidth - 0.12) / 2);
  shape(group, shell, paint, 0, 0, 0).name = 'body-paint';
  rounded(group, tires, 0, skirt + 0.046, 0, length - 0.41, 0.115, bodyWidth - 0.27, 0.029);

  const canopy = type === 'pickup' ? 0.29 : type === 'suv' ? 1.53 : 1.21;
  const row = [
    [-length * 0.27, belt - 0.02, 0.45 * bodyWidth],
    [-length * 0.117, roof - 0.059, 0.38 * bodyWidth],
    [canopy - 0.31, roof - 0.059, 0.38 * bodyWidth],
    [canopy, belt - 0.02, 0.45 * bodyWidth],
  ];
  const glass = new THREE.BufferGeometry();
  const corners = row.flatMap(([x, y, z]) => [x, y, -z, x, y, z]);
  glass.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  glass.setIndex([0,2,1,1,2,3, 2,4,3,3,4,5, 4,6,5,5,6,7, 0,4,2,0,6,4, 1,3,5,1,5,7]);
  glass.computeVertexNormals();
  glass.normalizeNormals();
  const shellGlass = carGlass.clone();
  shellGlass.side = THREE.DoubleSide;
  shape(group, glass, shellGlass, 0, 0, 0);
  const roofStart = row[1][0];
  const roofEnd = row[2][0];
  rounded(group, paint, (roofStart + roofEnd) / 2, roof - 0.054, 0, roofEnd - roofStart + 0.085, 0.108, bodyWidth * 0.79, 0.052).name = 'body-paint';
  if (type === 'pickup') {
    rounded(group, tires, end - 0.78, belt + 0.057, 0, 1.38, 0.074, bodyWidth * 0.75, 0.018);
    for (const z of [-bodyWidth * 0.42, bodyWidth * 0.42]) {
      rounded(group, paint, end - 0.77, belt + 0.112, z, 1.44, 0.19, 0.081, 0.029).name = 'body-paint';
    }
    rounded(group, paint, end - 0.07, belt + 0.112, 0, 0.11, 0.17, bodyWidth * 0.82, 0.024).name = 'body-paint';
  }
  for (const side of [-1, 1]) {
    const z = side * (bodyWidth / 2 - 0.04);
    const pillar = box(group, tires, 0.23, (roof + belt) / 2 - 0.04, side * bodyWidth * 0.416, 0.055, roof - belt - 0.075, 0.031);
    pillar.rotation.x = -side * 0.18;
    rounded(group, paint, row[0][0] + 0.18, belt + 0.11, z + side * 0.093, 0.193, 0.094, 0.175, 0.044).name = 'body-paint';
    rounded(group, headlight, start + 0.076, hood - 0.106, side * bodyWidth * 0.30, 0.12, 0.105, 0.43, 0.038);
    rounded(group, tailLight, end - 0.035, belt - 0.119, side * bodyWidth * 0.34, 0.084, 0.117, 0.34, 0.032);
    for (const x of [-axle, axle]) {
      const wheel = cylinder(group, tires, x, radius, z, radius, radius, 0.224, 28);
      wheel.rotation.x = Math.PI / 2;
      const face = cylinder(group, rim, x, radius, z + side * 0.105, radius * 0.66, radius * 0.66, 0.022, 20);
      face.rotation.x = Math.PI / 2;
      const hub = cylinder(group, tires, x, radius, z + side * 0.12, radius * 0.26, radius * 0.26, 0.011, 16);
      hub.rotation.x = Math.PI / 2;
    }
    for (const x of [-0.35, 0.54]) {
      rounded(group, rim, x, belt - 0.077, z + side * 0.084, 0.108, 0.024, 0.017, 0.007);
    }
  }
  rounded(group, tires, start - 0.015, hood - 0.255, 0, 0.072, 0.148, bodyWidth * 0.53, 0.024);
  rounded(group, tires, end + 0.012, skirt + 0.17, 0, 0.059, 0.112, bodyWidth * 0.73, 0.024);
  return group;
}

function branch(group, start, end, bottom, top) {
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  const delta = b.clone().sub(a);
  const middle = a.lerp(b, 0.5);
  const stem = cylinder(group, bark, middle.x, middle.y, middle.z, top, bottom, delta.length(), 10);
  stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
}

function foliage(group, clusters, palette, detail = 2) {
  const batches = palette.map(() => []);
  for (const [index, [x, y, z, horizontal, vertical]] of clusters.entries()) {
    const mesh = new THREE.IcosahedronGeometry(1, detail);
    mesh.scale(horizontal, vertical, horizontal * (0.83 + 0.17 * Math.sin(index * 1.3) ** 2));
    mesh.rotateY(index * 2.4);
    mesh.translate(x, y, z);
    batches[index % batches.length].push(mesh);
  }
  for (const [index, pieces] of batches.entries()) {
    if (!pieces.length) continue;
    shape(group, mergeGeometries(pieces), palette[index], 0, 0, 0);
    pieces.forEach((piece) => piece.dispose());
  }
}

const maple = new THREE.Group();
branch(maple, [0, 0, 0], [0.12, 2.98, 0.05], 0.16, 0.039);
const mapleClusters = [];
for (let i = 0; i < 15; i++) {
  const angle = i * 2.39996;
  const radius = 0.64 + (i * 13 % 9) * 0.091;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  const y = 2.36 + (i * 11 % 8) * 0.248;
  branch(maple, [0.06, 1.48 + (i % 3) * 0.25, 0.04], [x, y, z], 0.059, 0.014);
  mapleClusters.push([x, y, z, 0.50 + (i % 4) * 0.065, 0.42 + (i % 3) * 0.11]);
  mapleClusters.push([x * 1.34, y - 0.11, z * 1.34, 0.30 + (i % 3) * 0.07, 0.34]);
}
foliage(maple, mapleClusters, ['#ac603c', '#bf7743', '#cd8a4b', '#8a4832', '#ca9c5e', '#9b6639'].map((color) => material(color)));

const pine = new THREE.Group();
branch(pine, [0, 0, 0], [0, 4.7, 0], 0.16, 0.035);
const needles = ['#314d42', '#426050', '#4b6852'].map((color) => material(color, 0.96));
const pineBatches = needles.map(() => []);
for (let tier = 0; tier < 8; tier++) {
  const radius = 1.33 - tier * 0.151;
  const y = 1.27 + tier * 0.426;
  const crown = new THREE.ConeGeometry(radius, 0.84, 16);
  crown.rotateY(tier * 0.69);
  const positions = crown.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const variation = 1 + 0.09 * Math.sin(Math.atan2(z, x) * 5 + tier);
    positions.setXYZ(i, x * variation, positions.getY(i) - 0.05 * (variation - 1), z * variation);
  }
  crown.computeVertexNormals();
  crown.translate(0, y, 0);
  pineBatches[tier % needles.length].push(crown);
}
for (const [i, cones] of pineBatches.entries()) shape(pine, mergeGeometries(cones), needles[i], 0, 0, 0);

const palm = new THREE.Group();
let previous = [0, 0, 0];
for (let i = 1; i < 10; i++) {
  const y = i * 0.38;
  const point = [0.040 * i + 0.004 * i * i, y, 0.011 * i];
  const radius = 0.149 - i * 0.007;
  branch(palm, previous, point, radius + 0.01, radius);
  branch(palm, [point[0] - 0.003, y - 0.016, point[2]], point, radius + 0.014, radius);
  previous = point;
}
const palmColors = ['#536f44', '#69864a', '#7e9852'].map((color) => {
  const leaf = material(color, 0.82);
  leaf.side = THREE.DoubleSide;
  return leaf;
});
const leavesByColor = palmColors.map(() => []);
for (let i = 0; i < 10; i++) {
  const angle = i * 2.39996;
  const length = 1.65 + (i % 3) * 0.23;
  const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const across = new THREE.Vector3(-direction.z, 0, direction.x);
  const stem = new THREE.Vector3(...previous);
  const frondPoint = (t) => stem.clone().addScaledVector(direction, t * length)
    .add(new THREE.Vector3(0, Math.sin(Math.PI * t) * (0.45 + i % 3 * 0.12) - t * t * 0.52, 0));
  for (let j = 1; j < 8; j++) {
    const t = j / 8;
    const axial = frondPoint(t);
    for (const side of [-1, 1]) {
      const tail = frondPoint(Math.min(1, t + 0.2)).addScaledVector(across, side * Math.sin(t * Math.PI) * 0.37);
      tail.y -= 0.12;
      const edge = frondPoint(t + 0.09);
      const ridge = axial.clone().lerp(tail, 0.48).add(new THREE.Vector3(0, 0.026, 0));
      const positions = [axial, edge, ridge, edge, tail, ridge, tail, axial, ridge].flatMap((v) => v.toArray());
      const leaf = new THREE.BufferGeometry();
      leaf.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      leaf.computeVertexNormals();
      leavesByColor[(i + j) % palmColors.length].push(leaf);
    }
  }
}
for (const [i, leaflets] of leavesByColor.entries()) {
  shape(palm, mergeGeometries(leaflets), palmColors[i], 0, 0, 0);
  leaflets.forEach((leaf) => leaf.dispose());
}

const shrub = new THREE.Group();
branch(shrub, [0, 0, 0], [0, 0.4, 0], 0.095, 0.029);
foliage(shrub, [
  [0, 0.58, 0, 0.53, 0.47], [0.42, 0.35, 0, 0.37, 0.32], [-0.31, 0.32, 0.13, 0.37, 0.31],
  [0, 0.38, 0.34, 0.41, 0.35], [0, 0.34, -0.36, 0.40, 0.35], [-0.35, 0.42, -0.27, 0.26, 0.22],
], leaves);

const sedan = makeCar({ type: 'sedan', color: '#476b7a', length: 4.50, width: 1.83, axle: 1.31, roof: 1.43 });
const suv = makeCar({ type: 'suv', color: '#606953', length: 4.69, width: 1.91, axle: 1.37, roof: 1.72 });
const pickup = makeCar({ type: 'pickup', color: '#a2694b', length: 5.21, width: 2.02, axle: 1.54, roof: 1.82 });

const models = {
  chair, table, sofa, bed, toilet, sink, tree: oakTree,
  armchair, desk, 'coffee-table': coffeeTable, 'round-table': roundTable, bookshelf, bench, lamp,
  sedan, suv, pickup, maple, pine, palm, shrub,
};

const exporter = new GLTFExporter();
for (const [name, group] of Object.entries(models)) {
  group.name = name;
  const { min } = new THREE.Box3().setFromObject(group);
  const model = new THREE.Group();
  group.position.y -= min.y;
  model.add(group);
  const glb = await exporter.parseAsync(model, { binary: true });
  await writeFile(new URL(name + '.glb', folder), Buffer.from(glb));
}

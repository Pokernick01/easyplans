import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Door } from '@/types/elements';
import type { Point, Rect } from '@/types/geometry';
import { CUTAWAY_HEIGHT, buildWebGLPlan } from './plan-scene';
import { makeFurnitureControls } from './furniture-controls';
import type { FurnitureEditMode, FurnitureTransform } from './furniture-controls';
import { makeWalkCamera } from './walk-camera';
import type { WalkDirection } from './walk-camera';
import { defaultDoorOpen, walkDoors } from './walk-doors';
import { buildWalkNavigation } from './walk-navigation';
import { linkWalkStairs } from './walk-stairs';
import type { WalkStair } from './walk-stairs';

export type WalkPrompt =
  | { kind: 'open' | 'close' }
  | { kind: 'ascend' | 'descend' | 'climbing'; floor: string }
  | { kind: 'threshold' | 'blocked' };

type NearbyAction =
  | { door: ReturnType<typeof walkDoors>[number]; distance: number }
  | { stairs: WalkStair; distance: number };

export type CameraView = 'orbit' | 'top' | 'front';

function makeDaylight(renderer: THREE.WebGLRenderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#82a9d1');
  sky.addColorStop(0.44, '#dceafa');
  sky.addColorStop(0.51, '#f9ecda');
  sky.addColorStop(0.56, '#b4a99a');
  sky.addColorStop(1, '#716554');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const glare = ctx.createRadialGradient(42, 48, 2, 42, 48, 39);
  glare.addColorStop(0, '#fff7e6');
  glare.addColorStop(0.22, '#f9e4c4e8');
  glare.addColorStop(1, '#fae1bc00');
  ctx.fillStyle = glare;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromEquirectangular(texture);
  } finally {
    texture.dispose();
    generator.dispose();
  }
}

export function createPlanViewport(
  canvas: HTMLCanvasElement,
  pick: (id: string | null, point: Point | null) => void,
  fail: () => void,
  commitFurniture: (id: string, transform: FurnitureTransform) => void,
  setWalkPrompt: (prompt: WalkPrompt | null) => void,
  changeFloor: (index: number) => void,
) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setClearColor('#eeeae2');
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.09;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const daylight = makeDaylight(renderer);
  if (daylight) {
    scene.environment = daylight.texture;
    scene.environmentIntensity = 0.85;
    scene.environmentRotation.y = -0.42;
  }
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 5000);
  camera.position.set(6, 7, 8);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.enablePan = true;
  controls.zoomToCursor = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.015;
  controls.minZoom = 0.0001;
  controls.maxZoom = 15;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

  const light = new THREE.DirectionalLight('#fff0da', 2.7);
  light.castShadow = true;
  light.shadow.mapSize.set(1536, 1536);
  light.shadow.bias = -0.00018;
  light.shadow.normalBias = 0.025;
  light.shadow.intensity = 0.73;
  light.shadow.radius = 4;
  scene.add(light, light.target, new THREE.HemisphereLight('#e3efff', '#a88c72', 0.56));
  const plotMaterial = new THREE.MeshStandardMaterial({ color: '#d9d0bc', roughness: 0.93 });
  const groundMaterial = new THREE.ShadowMaterial({ color: '#514638', opacity: 0.22 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.19;
  ground.receiveShadow = true;
  scene.add(ground);
  const plot = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), plotMaterial);
  plot.receiveShadow = true;
  plot.visible = false;
  scene.add(plot);

  let model: ReturnType<typeof buildWebGLPlan> | null = null;
  let currentPlan: PlanModel | null = null;
  let neighbours: PlanModel[] = [];
  let linkedStairs: WalkStair[] = [];
  let nearbyDoors: ReturnType<typeof walkDoors> = [];
  let otherStorey: { floor: string; model: ReturnType<typeof buildWebGLPlan> } | null = null;
  let arrival: { floor: string; point: Point } | null = null;
  let climbFloor: string | null = null;
  let notice: 'threshold' | 'blocked' | null = null;
  let noticeTimer = 0;
  let promptKey = '';
  const doorStates = new Map<string, boolean>();
  let selected: THREE.BoxHelper | null = null;
  let selectedId: string | null = null;
  let cutaway = false;
  let frame = 0;
  let disposed = false;
  let assetKey = '';
  let frontAngle = 0;
  let aspect = 1;
  let displayWidth = 0;
  let displayHeight = 0;
  let bounds = new THREE.Box3();
  let projection: CameraView = 'orbit';
  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.012);
  const pointer = new THREE.Vector2();
  let pointerDown: { x: number; y: number; id: number } | null = null;
  let lookPointer: { x: number; y: number; id: number; traveled: number } | null = null;
  const walker = makeWalkCamera(schedule);
  const furniture = makeFurnitureControls(camera, canvas, () => {
    renderer.shadowMap.needsUpdate = true;
    schedule();
  }, (dragging) => {
    controls.enabled = !walker.active && !dragging;
    if (dragging) pointerDown = null;
  }, commitFurniture);
  scene.add(furniture.helper);

  function draw() {
    if (disposed) return;
    if (furniture.dragging) selected?.update();
    renderer.render(scene, walker.active ? walker.camera : camera);
  }

  function schedule() {
    if (disposed || frame) return;
    frame = requestAnimationFrame((time) => {
      frame = 0;
      try {
        walker.tick(time);
        publishPrompt();
        draw();
        if (walker.moving) schedule();
      } catch (error) {
        console.error('3D frame failed:', error);
        fail();
      }
    });
  }

  function showSelection(id: string | null) {
    selectedId = id;
    if (selected) {
      scene.remove(selected);
      selected.dispose();
      selected = null;
    }
    let match: THREE.Object3D | undefined;
    if (id) {
      model?.group.traverse((child) => {
        // A wall comes before its corner pieces, so the first match is the wall itself.
        if (!match && child.userData.elementId === id) match = child;
      });
    }
    if (match && !walker.active) {
      selected = new THREE.BoxHelper(match, '#22644e');
      scene.add(selected);
    }
    const editable = currentPlan?.furniture.some((item) => item.id === id && item.visible && !item.locked);
    furniture.select(!walker.active && editable ? id : null, !walker.active && editable ? match : undefined);
    schedule();
  }

  function fit(view: CameraView = projection) {
    projection = view;
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(1, size.length() / 2);
    const angle = THREE.MathUtils.degToRad(frontAngle);
    const direction = view === 'top'
      ? new THREE.Vector3(0, 1, 0.015)
      : view === 'front'
        ? new THREE.Vector3(Math.sin(angle), 0.14, -Math.cos(angle))
        : new THREE.Vector3(0.78, 0.84, 1);
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(direction.normalize(), radius * 3.6);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    const screenSpace = new THREE.Box3();
    for (const object of [...(model?.group.children ?? []), plot]) {
      const extent = new THREE.Box3().setFromObject(object);
      if (extent.isEmpty()) continue;
      for (const x of [extent.min.x, extent.max.x]) {
        for (const y of [extent.min.y, extent.max.y]) {
          for (const z of [extent.min.z, extent.max.z]) {
            screenSpace.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
          }
        }
      }
    }
    const offset = screenSpace.getCenter(new THREE.Vector3());
    offset.z = 0;
    offset.applyQuaternion(camera.quaternion);
    camera.position.add(offset);
    controls.target.add(offset);
    const span = screenSpace.getSize(new THREE.Vector3());
    camera.zoom = Math.min(aspect * 1.72 / Math.max(1, span.x), 1.60 / Math.max(1, span.y));
    camera.updateProjectionMatrix();
    controls.update();
    schedule();
  }

  const doorKey = (plan: PlanModel, door: Door) => plan.floor.id + '/' + door.id;
  const doorOpen = (plan: PlanModel, door: Door) => doorStates.get(doorKey(plan, door)) ?? defaultDoorOpen(door);
  const optionsFor = (plan: PlanModel, stairs: WalkStair[]) => ({
    doorOpen: (door: Door) => doorOpen(plan, door),
    linkedStairIds: stairs.flatMap((link) => link.sourceIds),
    stairOutlines: stairs.map((link) => link.outline),
  });

  function redrawModel() {
    renderer.shadowMap.needsUpdate = true;
    selected?.update();
    schedule();
  }

  function removeOtherStorey() {
    if (!otherStorey) return;
    scene.remove(otherStorey.model.group);
    otherStorey.model.dispose();
    otherStorey = null;
  }

  function showOtherStorey(destination: PlanModel, offset: number) {
    if (otherStorey?.floor === destination.floor.id) return otherStorey.model;
    removeOtherStorey();
    const stairs = linkedStairs.filter((link) =>
      link.lower.floor.id === destination.floor.id || link.upper.floor.id === destination.floor.id);
    const preview = buildWebGLPlan(destination, redrawModel, {
      doorOpen: (door) => doorOpen(destination, door), stairs, stairMeshes: false,
    });
    preview.group.position.y = offset;
    scene.add(preview.group);
    otherStorey = { floor: destination.floor.id, model: preview };
    ground.position.y = Math.min(0, offset) - 0.19;
    renderer.shadowMap.needsUpdate = true;
    return preview;
  }

  function updatePlan(plan: PlanModel, adjacent: PlanModel[] = neighbours, walkthrough = walker.active) {
    if (currentPlan?.id !== plan.id) doorStates.clear();
    if (walker.climbing) walker.cancelClimb();
    climbFloor = null;
    removeOtherStorey();
    ground.position.y = -0.19;
    currentPlan = plan;
    neighbours = adjacent;
    linkedStairs = walkthrough ? adjacent.flatMap((other) => other.activeFloorIndex < plan.activeFloorIndex
      ? linkWalkStairs(other, plan) : linkWalkStairs(plan, other)) : [];
    nearbyDoors = walkthrough ? walkDoors(plan) : [];
    const key = plan.id + '/' + plan.floor.id;
    const zoomToFit = bounds.isEmpty() || key !== assetKey;
    assetKey = key;
    furniture.select(null);
    if (model) {
      scene.remove(model.group);
      model.dispose();
    }
    model = buildWebGLPlan(plan, redrawModel, walkthrough
      ? { doorOpen: (door) => doorOpen(plan, door), stairs: linkedStairs }
      : undefined);
    renderer.shadowMap.needsUpdate = true;
    model.setCutaway(cutaway && !walkthrough);
    scene.add(model.group);
    bounds = new THREE.Box3().setFromObject(model.group);
    plot.visible = !bounds.isEmpty() && !linkedStairs.length;
    if (plot.visible) {
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const border = Math.max(0.42, Math.max(size.x, size.z) * 0.075);
      plot.position.set(center.x, -0.08, center.z);
      plot.scale.set(Math.max(0.7, size.x) + 2 * border, 0.16, Math.max(0.7, size.z) + 2 * border);
      plot.updateMatrixWorld();
      bounds.union(new THREE.Box3().setFromObject(plot));
    }
    if (!bounds.isEmpty()) {
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const spread = Math.max(4, size.length() * 0.83);
      light.target.position.copy(center);
      light.position.copy(center).add(new THREE.Vector3(-spread * 0.6, spread * 1.36, spread * 0.75));
      Object.assign(light.shadow.camera, {
        left: -spread, right: spread, top: spread, bottom: -spread,
        near: 0.05, far: spread * 4,
      });
      light.shadow.camera.updateProjectionMatrix();
    }
    const walkBounds = bounds.isEmpty()
      ? { x: -1, y: -1, width: 2, height: 2 }
      : { x: bounds.min.x, y: bounds.min.z, width: bounds.max.x - bounds.min.x, height: bounds.max.z - bounds.min.z };
    const landing = arrival?.floor === plan.floor.id ? arrival.point : undefined;
    arrival = null;
    walker.updatePlan(plan, walkBounds, zoomToFit, frontAngle, optionsFor(plan, linkedStairs), landing);
    if (zoomToFit && !walkthrough) fit();
    showSelection(selectedId);
    schedule();
  }

  function walkAction(pickedDoor?: string): NearbyAction | undefined {
    if (!walker.active || walker.climbing || !currentPlan || !walker.navigation) return;
    const origin = walker.origin;
    const direction = walker.camera.getWorldDirection(new THREE.Vector3());
    const distanceTo = (point: Point) => Math.hypot(point.x - origin.x, point.y - origin.y);
    const faces = (point: Point, distance: number) => distance < 1.0 ||
      direction.x * (point.x - origin.x) + direction.z * (point.y - origin.y) > distance * 0.12;
    const doors = nearbyDoors.flatMap((door) => {
      const distance = distanceTo(door.center);
      return distance <= 2.05 && (pickedDoor ? door.door.id === pickedDoor : faces(door.center, distance)) &&
        (door.inThreshold(origin) || door.approaches.some((point) => walker.navigation?.canReach(origin, point)))
        ? [{ door, distance }] : [];
    });
    const stairs = pickedDoor ? [] : linkedStairs.flatMap((stairs) => {
      const path = stairs.lower.floor.id === currentPlan?.floor.id ? stairs.path : stairs.path.slice().reverse();
      const distance = distanceTo(path[0]);
      return distance <= 1.20 && walker.navigation?.canReach(origin, path[0]) ? [{ stairs, distance: distance + 0.45 }] : [];
    });
    return [...doors, ...stairs].sort((a, b) => a.distance - b.distance)[0];
  }

  function publishPrompt() {
    const action = walkAction();
    let prompt: WalkPrompt | null = null;
    if (climbFloor) prompt = { kind: 'climbing', floor: climbFloor };
    else if (notice) prompt = { kind: notice };
    else if (currentPlan && action) {
      if ('door' in action) prompt = { kind: doorOpen(currentPlan, action.door.door) ? 'close' : 'open' };
      else {
        const link = action.stairs;
        const up = link.lower.floor.id === currentPlan.floor.id;
        const destination = up ? link.upper : link.lower;
        showOtherStorey(destination, up ? link.height : -link.height);
        prompt = { kind: up ? 'ascend' : 'descend', floor: destination.floor.name };
      }
    }
    const key = JSON.stringify(prompt);
    if (key !== promptKey) {
      promptKey = key;
      setWalkPrompt(prompt);
    }
  }

  function showNotice(kind: 'threshold' | 'blocked') {
    notice = kind;
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      notice = null;
      schedule();
    }, 2500);
    schedule();
  }

  function interact(pickedDoor?: string) {
    if (!currentPlan) return;
    const action = walkAction(pickedDoor);
    if (!action) return;
    notice = null;
    if ('door' in action) {
      const { door, inThreshold } = action.door;
      const open = doorOpen(currentPlan, door);
      if (open && inThreshold(walker.origin)) return showNotice('threshold');
      doorStates.set(doorKey(currentPlan, door), !open);
      updatePlan(currentPlan);
      return;
    }
    const link = action.stairs;
    const up = link.lower.floor.id === currentPlan.floor.id;
    const destination = up ? link.upper : link.lower;
    const offset = up ? link.height : -link.height;
    const path = (up ? link.path : link.path.slice().reverse()).map((point) => ({
      ...point, elevation: point.elevation - (up ? 0 : link.height),
    }));
    const landing = path[path.length - 1];
    const neighbour = showOtherStorey(destination, offset);
    const extent = new THREE.Box3().setFromObject(neighbour.group);
    // Without a drawn room, the stair itself defines the minimum area of the landing.
    link.outline.forEach(({ x, y }) => extent.expandByPoint(new THREE.Vector3(x, 0, y)));
    extent.expandByScalar(0.85);
    const margin: Rect = { x: extent.min.x, y: extent.min.z, width: extent.max.x - extent.min.x, height: extent.max.z - extent.min.z };
    const navigation = buildWalkNavigation(destination, margin, optionsFor(destination, [link]));
    if (!navigation.allowed(landing)) return showNotice('blocked');
    climbFloor = destination.floor.name;
    releaseWalkInputs();
    walker.climb([{ ...walker.origin, elevation: 0 }, ...path], () => {
      arrival = { floor: destination.floor.id, point: landing };
      ground.position.y = -0.19;
      changeFloor(destination.activeFloorIndex);
    });
    redrawModel();
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || (width === displayWidth && height === displayHeight)) return;
    const previousAspect = aspect;
    const hadSize = displayWidth > 0;
    displayWidth = width;
    displayHeight = height;
    aspect = width / height;
    camera.left = -aspect;
    camera.right = aspect;
    camera.zoom *= hadSize ? Math.min(1, aspect / previousAspect) : 1;
    camera.updateProjectionMatrix();
    walker.resize(aspect);
    renderer.setSize(width, height, false);
    schedule();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  function onDown(event: PointerEvent) {
    if (walker.active) {
      if (event.button === 0 && !lookPointer && !walker.climbing) {
        lookPointer = { x: event.clientX, y: event.clientY, id: event.pointerId, traveled: 0 };
        canvas.setPointerCapture(event.pointerId);
      }
      return;
    }
    if (event.button === 0 && event.isPrimary && !furniture.dragging) {
      pointerDown = { x: event.clientX, y: event.clientY, id: event.pointerId };
    } else {
      pointerDown = null;
    }
  }

  function onMove(event: PointerEvent) {
    if (!walker.active || event.pointerId !== lookPointer?.id) return;
    const dx = event.clientX - lookPointer.x;
    const dy = event.clientY - lookPointer.y;
    lookPointer.traveled += Math.hypot(dx, dy);
    walker.look(dx, dy);
    lookPointer.x = event.clientX;
    lookPointer.y = event.clientY;
  }

  function onUp(event: PointerEvent) {
    if (walker.active) {
      if (lookPointer?.id !== event.pointerId) return;
      const travel = lookPointer.traveled + Math.hypot(event.clientX - lookPointer.x, event.clientY - lookPointer.y);
      lookPointer = null;
      if (travel > 7 || !model) return;
      const rect = canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      raycaster.setFromCamera(pointer, walker.camera);
      const hit = raycaster.intersectObject(model.group).find((candidate) => candidate.object.visible);
      for (let node = hit?.object; node; node = node.parent ?? undefined) {
        const id = node.userData.elementId;
        if (typeof id === 'string') {
          interact(id);
          break;
        }
      }
      return;
    }
    const start = pointerDown;
    pointerDown = null;
    if (!start || event.pointerId !== start.id || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    raycaster.setFromCamera(pointer, camera);
    const onFloor = raycaster.ray.intersectPlane(floorPlane, new THREE.Vector3());
    for (const hit of (model ? raycaster.intersectObject(model.group) : [])) {
      if (!hit.object.visible) continue;
      if (cutaway && hit.point.y > CUTAWAY_HEIGHT && hit.object instanceof THREE.Mesh &&
          hit.object.material instanceof THREE.Material && hit.object.material.clippingPlanes?.length) continue;
      for (let ancestor: THREE.Object3D | null = hit.object; ancestor; ancestor = ancestor.parent) {
        if (typeof ancestor.userData.elementId === 'string') {
          pick(ancestor.userData.elementId, onFloor && { x: onFloor.x, y: onFloor.z });
          return;
        }
      }
    }
    pick(null, onFloor && { x: onFloor.x, y: onFloor.z });
  }

  function onCancel(event: PointerEvent) {
    if (lookPointer?.id === event.pointerId) lookPointer = null;
    pointerDown = null;
    furniture.cancel();
  }

  function releaseWalkInputs() {
    if (lookPointer && canvas.hasPointerCapture(lookPointer.id)) canvas.releasePointerCapture(lookPointer.id);
    lookPointer = null;
    walker.stop();
  }

  function enterWalk() {
    if (!currentPlan) return false;
    updatePlan(currentPlan, neighbours, true);
    if (bounds.isEmpty() || !walker.enter(selectedId, frontAngle)) {
      updatePlan(currentPlan, neighbours, false);
      return false;
    }
    pointerDown = null;
    notice = null;
    controls.enabled = false;
    showSelection(selectedId);
    return true;
  }

  function exitWalk() {
    if (!walker.active) return;
    releaseWalkInputs();
    walker.exit();
    doorStates.clear();
    notice = null;
    controls.enabled = true;
    if (currentPlan) updatePlan(currentPlan);
  }

  function onLost(event: Event) {
    event.preventDefault();
    fail();
  }

  controls.addEventListener('change', schedule);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  window.addEventListener('blur', releaseWalkInputs);
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    updatePlan,
    select: showSelection,
    fit,
    enterWalk,
    exitWalk,
    interact,
    resetWalk() {
      releaseWalkInputs();
      if (walker.climbing && currentPlan) updatePlan(currentPlan);
      walker.reset(selectedId, frontAngle);
      schedule();
    },
    stopWalking: releaseWalkInputs,
    walkInput(key: string, direction: WalkDirection | null) {
      walker.setInput(key, direction);
    },
    stepWalk(direction: WalkDirection) {
      walker.step(direction);
    },
    lookWalk(dx: number, dy: number) {
      walker.look(dx, dy);
    },
    setFurnitureMode(mode: FurnitureEditMode | null) {
      furniture.setMode(mode);
    },
    setFurnitureSnap: furniture.setSnap,
    nudgeFurniture: furniture.nudge,
    cancelFurniture: furniture.cancel,
    setFrontAngle(angle: number) { frontAngle = angle; },
    cut(enabled: boolean) {
      cutaway = enabled;
      model?.setCutaway(enabled && !walker.active);
      renderer.shadowMap.needsUpdate = true;
      schedule();
    },
    orbit(horizontal: number, vertical: number) {
      const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      spherical.theta += horizontal;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + vertical, 0.025, controls.maxPolarAngle);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
      controls.update();
      schedule();
    },
    zoom(factor: number) {
      camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      schedule();
    },
    snapshot(transparent = false) {
      const wasSelected = selected?.visible;
      const handlesVisible = furniture.helper.visible;
      if (selected) selected.visible = false;
      furniture.helper.visible = false;
      if (transparent) {
        renderer.setClearAlpha(0);
        ground.visible = false;
      }
      try {
        draw();
        const output = document.createElement('canvas');
        output.width = canvas.width;
        output.height = canvas.height;
        output.getContext('2d')?.drawImage(canvas, 0, 0);
        return output;
      } finally {
        if (selected && wasSelected !== undefined) selected.visible = wasSelected;
        furniture.helper.visible = handlesVisible;
        if (transparent) {
          renderer.setClearAlpha(1);
          ground.visible = true;
        }
        schedule();
      }
    },
    dispose() {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      controls.removeEventListener('change', schedule);
      controls.dispose();
      furniture.dispose();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('webglcontextlost', onLost);
      window.removeEventListener('blur', releaseWalkInputs);
      releaseWalkInputs();
      window.clearTimeout(noticeTimer);
      removeOtherStorey();
      selected?.dispose();
      model?.dispose();
      light.shadow.dispose();
      plot.geometry.dispose();
      ground.geometry.dispose();
      plotMaterial.dispose();
      groundMaterial.dispose();
      daylight?.dispose();
      renderer.dispose();
    },
  };
}

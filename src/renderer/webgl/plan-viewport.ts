import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PlanModel } from '@/engine/geometry/plan-model';
import type { Point } from '@/types/geometry';
import { CUTAWAY_HEIGHT, buildWebGLPlan } from './plan-scene';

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

  function draw() {
    if (!disposed) renderer.render(scene, camera);
  }

  function schedule() {
    if (disposed || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      try {
        draw();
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
        if (child.userData.elementId === id) match = child;
      });
    }
    if (match) {
      selected = new THREE.BoxHelper(match, '#22644e');
      scene.add(selected);
    }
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

  function updatePlan(plan: PlanModel) {
    const key = plan.id + '/' + plan.floor.id;
    const zoomToFit = bounds.isEmpty() || key !== assetKey;
    assetKey = key;
    if (model) {
      scene.remove(model.group);
      model.dispose();
    }
    model = buildWebGLPlan(plan, () => {
      renderer.shadowMap.needsUpdate = true;
      schedule();
    });
    renderer.shadowMap.needsUpdate = true;
    model.setCutaway(cutaway);
    scene.add(model.group);
    bounds = new THREE.Box3().setFromObject(model.group);
    plot.visible = !bounds.isEmpty();
    if (plot.visible) {
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const border = Math.max(0.42, Math.max(size.x, size.z) * 0.075);
      plot.position.set(center.x, -0.08, center.z);
      plot.scale.set(Math.max(0.7, size.x) + 2 * border, 0.16, Math.max(0.7, size.z) + 2 * border);
      plot.updateMatrixWorld();
      bounds.union(new THREE.Box3().setFromObject(plot));

      const spread = Math.max(4, size.length() * 0.83);
      light.target.position.copy(center);
      light.position.copy(center).add(new THREE.Vector3(-spread * 0.6, spread * 1.36, spread * 0.75));
      Object.assign(light.shadow.camera, {
        left: -spread, right: spread, top: spread, bottom: -spread,
        near: 0.05, far: spread * 4,
      });
      light.shadow.camera.updateProjectionMatrix();
    }
    if (zoomToFit) fit();
    showSelection(selectedId);
    schedule();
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
    renderer.setSize(width, height, false);
    schedule();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  function onDown(event: PointerEvent) {
    if (event.button === 0 && event.isPrimary) {
      pointerDown = { x: event.clientX, y: event.clientY, id: event.pointerId };
    } else {
      pointerDown = null;
    }
  }

  function onUp(event: PointerEvent) {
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

  function onCancel() {
    pointerDown = null;
  }

  function onLost(event: Event) {
    event.preventDefault();
    fail();
  }

  controls.addEventListener('change', schedule);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('webglcontextlost', onLost);

  return {
    updatePlan,
    select: showSelection,
    fit,
    setFrontAngle(angle: number) { frontAngle = angle; },
    cut(enabled: boolean) {
      cutaway = enabled;
      model?.setCutaway(enabled);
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
      if (selected) selected.visible = false;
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
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('webglcontextlost', onLost);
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

import { Vector3 } from 'three';
import type { Object3D, OrthographicCamera } from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { Point } from '@/types/geometry';

export type FurnitureEditMode = 'move' | 'rotate';
export interface FurnitureTransform {
  position: Point;
  rotation: number;
}

function pose(object: Object3D): FurnitureTransform {
  const direction = new Vector3(1, 0, 0).applyQuaternion(object.quaternion);
  const degrees = Math.atan2(direction.z, direction.x) * 180 / Math.PI;
  return {
    position: { x: object.position.x, y: object.position.z },
    rotation: ((Math.round(degrees * 1000) / 1000) % 360 + 360) % 360,
  };
}

export function makeFurnitureControls(
  camera: OrthographicCamera,
  canvas: HTMLCanvasElement,
  changed: () => void,
  busy: (dragging: boolean) => void,
  commit: (id: string, transform: FurnitureTransform) => void,
) {
  const handles = new TransformControls(camera, canvas);
  const helper = handles.getHelper();
  handles.enabled = false;
  handles.setSize(0.79);
  handles.setColors('#d74b38', '#368d61', '#4285e0', '#f1b74b');
  handles.setSpace('world');
  handles.showE = false;
  handles.showXYZE = false;
  handles.showXY = false;
  handles.showYZ = false;
  handles.setRotationSnap(Math.PI / 36);

  let selected: { id: string; object: Object3D } | null = null;
  let start: FurnitureTransform | null = null;
  let mode: FurnitureEditMode | null = null;
  let canceling = false;

  handles.addEventListener('change', changed);
  handles.addEventListener('dragging-changed', ({ value }) => busy(Boolean(value)));
  handles.addEventListener('mouseDown', () => {
    start = selected ? pose(selected.object) : null;
  });
  handles.addEventListener('mouseUp', () => {
    const initial = start;
    const target = selected;
    start = null;
    if (!target || !initial || canceling) return;
    const next = pose(target.object);
    if (Math.hypot(next.position.x - initial.position.x, next.position.y - initial.position.y) < 0.0001 &&
        Math.abs(next.rotation - initial.rotation) < 0.0001) return;
    // TransformControls is still finishing its pointer event during mouseUp.
    queueMicrotask(() => {
      if (selected === target) commit(target.id, next);
    });
  });
  handles.addEventListener('objectChange', changed);

  function cancel() {
    if (!handles.dragging) return false;
    canceling = true;
    handles.reset();
    handles.pointerUp(null);
    start = null;
    canceling = false;
    changed();
    return true;
  }

  function configure() {
    cancel();
    handles.detach();
    handles.enabled = Boolean(selected && mode);
    if (!selected || !mode) return;
    const { object } = selected;
    const move = mode === 'move';
    handles.setMode(move ? 'translate' : 'rotate');
    handles.showX = move;
    handles.showY = !move;
    handles.showZ = move;
    handles.showXZ = move;
    handles.minY = object.position.y;
    handles.maxY = object.position.y;
    handles.attach(object);
  }

  return {
    helper,
    cancel,
    get dragging() { return handles.dragging; },
    select(id: string | null, object?: Object3D) {
      if (id === selected?.id && object === selected?.object) return;
      cancel();
      selected = id && object ? { id, object } : null;
      configure();
    },
    setMode(next: FurnitureEditMode | null) {
      if (mode === next) return;
      mode = next;
      configure();
    },
    setSnap(enabled: boolean) {
      // The drafting grid defaults to 1 m. Furniture needs finer increments.
      handles.setTranslationSnap(enabled ? 0.1 : null);
    },
    nudge(delta: Point, degrees: number) {
      if (!selected || handles.dragging) return;
      const current = pose(selected.object);
      commit(selected.id, {
        position: { x: current.position.x + delta.x, y: current.position.y + delta.y },
        rotation: ((current.rotation + degrees) % 360 + 360) % 360,
      });
    },
    dispose() {
      cancel();
      handles.detach();
      handles.dispose();
    },
  };
}

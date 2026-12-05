import { CanvasTexture, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import type { Texture } from 'three';

const stone = new Set(['stone', 'brick', 'block', 'tile', 'ceramic', 'hexagonal']);
const timber = new Set(['wood', 'parquet', 'herringbone']);

export function makeSurfaceTexture(pattern: string): CanvasTexture | null {
  if (pattern === 'solid') return null;
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deterministic grain keeps texture appearance stable across geometry edits.
  let seed = 47;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const gray = (value: number) => 'rgb(' + value + ' ' + value + ' ' + value + ')';
  ctx.fillStyle = '#ededed';
  ctx.fillRect(0, 0, size, size);

  if (stone.has(pattern)) {
    const brick = pattern === 'brick' || pattern === 'block' || pattern === 'stone';
    const courses = brick ? (pattern === 'brick' ? 8 : 4) : 3;
    const blocks = pattern === 'brick' ? 3 : 2;
    const w = size / blocks;
    const h = size / courses;
    ctx.fillStyle = '#b7b7b7';
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < courses; row++) {
      for (let col = 0; col < blocks; col++) {
        const x = col * w - (brick && row % 2 ? w / 2 : 0);
        ctx.fillStyle = gray(222 + Math.floor(noise() * 30));
        ctx.fillRect(x + 0.9, row * h + 0.9, w - 1.8, h - 1.8);
        if (x < 0) ctx.fillRect(x + size + 0.9, row * h + 0.9, w - 1.8, h - 1.8);
      }
    }
  } else if (timber.has(pattern)) {
    const boards = 7;
    const boardWidth = size / boards;
    for (let board = 0; board < boards; board++) {
      const x = board * boardWidth;
      ctx.fillStyle = gray(224 + Math.floor(noise() * 29));
      ctx.fillRect(x, 0, boardWidth, size);
      ctx.fillStyle = '#adadad';
      ctx.fillRect(x, 0, 0.6, size);
      ctx.fillRect(x, (board * 39) % size, boardWidth, 0.7);
      for (let grain = 1; grain < 8; grain++) {
        const gx = x + grain * boardWidth / 8;
        ctx.strokeStyle = grain % 2 ? '#aaa2' : '#fff4';
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx - 2, 46, gx + 3, 82, gx, size);
        ctx.stroke();
      }
    }
  }

  for (let i = 0; i < 1350; i++) {
    ctx.fillStyle = i % 2 ? '#0001' : '#fff5';
    ctx.fillRect(noise() * size, noise() * size, pattern === 'grass' ? 2 : 1, 1);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}


const photoSources: Record<string, { file: string; meters: number; relief: number }> = {
  brick: { file: 'brick', meters: 1.65, relief: 0.85 },
  block: { file: 'brick', meters: 2.6, relief: 0.7 },
  wood: { file: 'oak', meters: 1.8, relief: 0.5 },
  concrete: { file: 'concrete', meters: 2.8, relief: 0.8 },
  plaster: { file: 'plaster', meters: 1.55, relief: 0.62 },
  drywall: { file: 'plaster', meters: 2.5, relief: 0.28 },
  stucco: { file: 'plaster', meters: 1.25, relief: 1 },
  marble: { file: 'marble', meters: 2.5, relief: 0.3 },
  stone: { file: 'stone', meters: 2.25, relief: 0.9 },
  tile: { file: 'tile', meters: 1.75, relief: 0.65 },
  ceramic: { file: 'tile', meters: 1.15, relief: 0.57 },
};

type TextureSet = { color: Texture; normal: Texture; meters: number; relief: number };
const loader = new TextureLoader();
const photos = new Map<string, Promise<TextureSet>>();

export function loadSurfaceMaps(pattern: string): Promise<TextureSet> | undefined {
  if (!Object.hasOwn(photoSources, pattern)) return undefined;
  const source = photoSources[pattern];
  const previous = photos.get(source.file);
  if (previous) return previous.then((maps) => ({ ...maps, meters: source.meters, relief: source.relief }));

  // The original image assets are shared across scene rebuilds. Each material
  // controls its UV scale so a texture can be reused on different surfaces.
  const root = import.meta.env.BASE_URL + 'materials/' + source.file;
  const pending = Promise.all([
    loader.loadAsync(root + '-color.webp'),
    loader.loadAsync(root + '-normal.webp'),
  ]).then(([color, normal]) => {
    color.colorSpace = SRGBColorSpace;
    for (const texture of [color, normal]) {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.anisotropy = 8;
    }
    return { color, normal, meters: source.meters, relief: source.relief };
  }).catch((error: unknown) => {
    photos.delete(source.file);
    throw error;
  });
  photos.set(source.file, pending);
  return pending;
}

export function surfaceRepeat(pattern: string): number {
  return Object.hasOwn(photoSources, pattern) ? 1 / photoSources[pattern].meters : 1;
}

export function makeContactTexture(): CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const falloff = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  falloff.addColorStop(0, 'rgba(0, 0, 0, 0.63)');
  falloff.addColorStop(0.48, 'rgba(0, 0, 0, 0.32)');
  falloff.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

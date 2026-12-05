export const materialPresets = {
  plaster: { color: '#f0e9db', texture: 'plaster', roughness: 0.9, metalness: 0 },
  brick: { color: '#c2927b', texture: 'brick', roughness: 0.92, metalness: 0 },
  concrete: { color: '#b8b6ad', texture: 'concrete', roughness: 0.84, metalness: 0 },
  stone: { color: '#c8b5a1', texture: 'stone', roughness: 0.86, metalness: 0 },
  oak: { color: '#d1a982', texture: 'wood', roughness: 0.62, metalness: 0 },
  walnut: { color: '#79604c', texture: 'wood', roughness: 0.48, metalness: 0 },
  tile: { color: '#e8e2d7', texture: 'tile', roughness: 0.35, metalness: 0 },
  marble: { color: '#ede9e2', texture: 'marble', roughness: 0.23, metalness: 0 },
  grass: { color: '#728856', texture: 'grass', roughness: 0.98, metalness: 0 },
  whitePaint: { color: '#f2eee5', texture: 'solid', roughness: 0.42, metalness: 0 },
  paintedSteel: { color: '#343a3b', texture: 'solid', roughness: 0.37, metalness: 0.43 },
  aluminum: { color: '#777e80', texture: 'solid', roughness: 0.28, metalness: 0.74 },
  whiteAluminum: { color: '#e6e6df', texture: 'solid', roughness: 0.36, metalness: 0.34 },
} as const;

export const wallMaterials = ['plaster', 'brick', 'concrete', 'stone', 'oak'] as const;
export const floorMaterials = ['oak', 'walnut', 'tile', 'marble', 'concrete', 'grass'] as const;
export const doorMaterials = ['oak', 'walnut', 'whitePaint', 'paintedSteel'] as const;
export const windowMaterials = ['aluminum', 'whiteAluminum', 'paintedSteel', 'oak'] as const;

export const glazingPresets = {
  clear: { color: '#c6e3eb', opacity: 0.24, roughness: 0.08 },
  frosted: { color: '#e6edee', opacity: 0.79, roughness: 0.65 },
  tinted: { color: '#527e85', opacity: 0.58, roughness: 0.17 },
} as const;

export const glazingMaterials = ['clear', 'frosted', 'tinted'] as const;

export type MaterialId = keyof typeof materialPresets;
export type WallMaterial = (typeof wallMaterials)[number];
export type FloorMaterial = (typeof floorMaterials)[number];
export type DoorMaterial = (typeof doorMaterials)[number];
export type WindowMaterial = (typeof windowMaterials)[number];
export type GlazingMaterial = (typeof glazingMaterials)[number];

export function getMaterialPreset(id: MaterialId | undefined) {
  return id && Object.hasOwn(materialPresets, id) ? materialPresets[id] : undefined;
}

import type { Door, Wall, Window } from '@/types/elements';

export type Opening = {
  start: number;
  end: number;
  bottom: number;
  top: number;
  element: Door | Window;
};

export function wallOpenings(wall: Wall, length: number, height: number, elements: (Door | Window)[]): Opening[] {
  return elements.flatMap((element) => {
    if (!element.visible || element.wallId !== wall.id) return [];
    const center = element.position * length;
    const start = Math.max(0, center - element.width / 2);
    const end = Math.min(length, center + element.width / 2);
    const sill = element.type === 'window' ? Math.max(0, element.sillHeight ?? 0.9) : 0;
    const top = Math.min(height, sill + (element.height ?? (element.type === 'door' ? 2.1 : 1.2)));
    return end - start > 0.001 && top - sill > 0.001 ? [{ start, end, bottom: sill, top, element }] : [];
  });
}

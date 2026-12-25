import type { Project } from '@/types/project';

export const PROJECT_EXTENSION = '.easyplan';

/** Parse JSON without the keys that could tamper with object prototypes. */
function parseSafely(text: string): unknown {
  return JSON.parse(text, (key, value: unknown) =>
    key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value);
}

function isProject(data: unknown): data is Project {
  if (data === null || typeof data !== 'object') return false;
  const { id, name, floors } = data as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string' && Array.isArray(floors) && floors.length > 0 &&
    floors.every((floor: unknown) => {
      if (floor === null || typeof floor !== 'object') return false;
      const { elements } = floor as Record<string, unknown>;
      return elements !== null && typeof elements === 'object';
    });
}

/** Read a saved project, or return null when the text is not one. */
export function parseProject(text: string): Project | null {
  try {
    const data = parseSafely(text);
    return isProject(data) ? data : null;
  } catch {
    return null;
  }
}

export function hasContent(project: Project): boolean {
  return project.floors.some((floor) => Object.keys(floor.elements).length > 0);
}

/** Make a name usable as a file name while keeping accents and spaces. */
export function toFileName(name: string, fallback = 'plano'): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
  return cleaned.slice(0, 120).trim() || fallback;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser time to start reading before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

let capture: ((transparent: boolean) => HTMLCanvasElement) | null = null;

export function setViewerCapture(callback: (transparent: boolean) => HTMLCanvasElement): () => void {
  capture = callback;
  return () => {
    if (capture === callback) capture = null;
  };
}

export function captureViewer(transparent: boolean): HTMLCanvasElement | null {
  return capture?.(transparent) ?? null;
}

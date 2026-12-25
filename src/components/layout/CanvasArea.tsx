import { useEffect, useRef } from 'react';
import { Camera } from '@/renderer/camera';
import { CanvasManager } from '@/renderer/canvas-manager';
import { RenderLoop } from '@/renderer/render-loop';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { toolManager } from '@/tools/tool-manager';
import { useTranslation } from '@/utils/i18n';
import { attachCanvasInput } from '@/components/canvas/canvas-input';
import { drawView } from '@/components/canvas/draw-view';
import { VIEW_PRESETS } from '@/components/canvas/basic-3d';
import { EmptyPlan } from '@/components/canvas/EmptyPlan';
import { InlineEditor } from '@/components/canvas/InlineEditor';
import { Scrollbars } from '@/components/canvas/Scrollbars';

/** The drawing area. Everything on the plan is painted here; the DOM only holds what is typed or clicked. */
export function CanvasArea() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inPlan = useUIStore((s) => s.viewMode !== 'isometric');
  const t = useTranslation();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const camera = new Camera();
    const draw = () => drawView(manager, camera, input.isInside());
    const loop = new RenderLoop(draw);
    const repaint = () => loop.requestFrame();
    const resized = () => {
      useUIStore.getState().setViewport(manager.getWidth(), manager.getHeight());
      // Resizing clears the canvas, so repaint before the browser shows it.
      draw();
    };
    const manager = new CanvasManager(canvas, resized);
    const input = attachCanvasInput(canvas, camera, repaint);
    useUIStore.getState().setViewport(manager.getWidth(), manager.getHeight());

    toolManager.setActiveTool(useUIStore.getState().activeTool);
    input.updateCursor();
    const unsubscribeProject = useProjectStore.subscribe(repaint);
    const unsubscribeUI = useUIStore.subscribe((state, previous) => {
      if (state.activeTool !== previous.activeTool) {
        toolManager.setActiveTool(state.activeTool);
        input.updateCursor();
      }
      repaint();
    });
    // Keys change what a tool shows without going through a store.
    window.addEventListener('keydown', repaint);
    // Labels drawn before the interface font arrives use a fallback.
    void document.fonts?.ready.then(repaint);
    loop.start();

    return () => {
      toolManager.cancel();
      loop.stop();
      input.detach();
      manager.destroy();
      unsubscribeProject();
      unsubscribeUI();
      window.removeEventListener('keydown', repaint);
    };
  }, []);

  return (
    <div className="ep-canvas-area">
      <canvas ref={canvasRef} className="ep-canvas" tabIndex={0} aria-label={t(inPlan ? 'canvas.label' : 'view.isometric')} />
      {inPlan ? (
        <>
          <Scrollbars />
          <EmptyPlan />
          <InlineEditor />
        </>
      ) : (
        <div className="ep-basic-views" role="group" aria-label={t('viewer.camera')}>
          {VIEW_PRESETS.map(({ label, rotation, elevation }) => (
            <button
              key={label}
              type="button"
              className="ep-btn-secondary"
              onClick={() => useUIStore.setState({ isoRotation: rotation, isoElevation: elevation })}
            >
              {t(label)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

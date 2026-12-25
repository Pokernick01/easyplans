/** Draws at most once per animation frame, and only when something asked for it. */
export class RenderLoop {
  private frameId = 0;
  private running = false;
  private readonly draw: () => void;

  constructor(draw: () => void) {
    this.draw = draw;
  }

  start(): void {
    this.running = true;
    this.requestFrame();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
  }

  requestFrame(): void {
    if (!this.running || this.frameId) return;
    this.frameId = requestAnimationFrame(() => {
      this.frameId = 0;
      this.draw();
    });
  }
}

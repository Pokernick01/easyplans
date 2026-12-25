import type { WindowStyle } from '@/types/elements';
import type { OpeningSpot } from '@/engine/geometry/opening-placement';
import type { ToolPreview } from './base-tool';
import { OpeningTool } from './opening-tool';
import { useProjectStore } from '@/store/project-store';
import { useUIStore } from '@/store/ui-store';
import { DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_SILL, DEFAULT_WINDOW_WIDTH } from '@/utils/constants';

const WIDTHS: Record<WindowStyle, number> = {
  single: DEFAULT_WINDOW_WIDTH, double: 1.6, sliding: 1.8, fixed: 1.2, casement: 0.9, awning: 0.9,
};

/** Places windows on walls. */
export class WindowTool extends OpeningTool {
  readonly name = 'window';

  getPreview(): ToolPreview | null {
    if (!this.spot) return null;
    const { activeWindowStyle } = useUIStore.getState();
    return {
      type: 'window',
      wallId: this.spot.wallId,
      position: this.spot.position,
      symbol: { width: this.width(), windowStyle: activeWindowStyle },
    };
  }

  protected width(): number {
    return WIDTHS[useUIStore.getState().activeWindowStyle];
  }

  protected place(spot: OpeningSpot, floorIndex: number): void {
    useProjectStore.getState().addWindow({
      floorIndex,
      locked: false,
      visible: true,
      wallId: spot.wallId,
      position: spot.position,
      width: this.width(),
      height: DEFAULT_WINDOW_HEIGHT,
      sillHeight: DEFAULT_WINDOW_SILL,
      windowStyle: useUIStore.getState().activeWindowStyle,
    });
  }
}

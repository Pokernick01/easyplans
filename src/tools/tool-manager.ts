import type { Point } from '@/types/geometry';
import type { ToolType } from '@/types/tools';
import type { SnapHit } from '@/engine/snapping/object-snap';
import type { BaseTool, Readout, ToolPreview } from './base-tool';

import { SelectTool } from './select-tool';
import { WallTool } from './wall-tool';
import { DoorTool } from './door-tool';
import { WindowTool } from './window-tool';
import { RoomTool } from './room-tool';
import { DimensionTool } from './dimension-tool';
import { TextTool } from './text-tool';
import { StampTool } from './stamp-tool';
import { EraserTool } from './eraser-tool';
import { ArchLineTool } from './archline-tool';
import { StairTool } from './stair-tool';
import { ShapeTool } from './shape-tool';
import { MeasureTool } from './measure-tool';

/** Holds every tool and forwards canvas events to the active one. */
export class ToolManager {
  private tools = new Map<ToolType, BaseTool>([
    new SelectTool(), new WallTool(), new DoorTool(), new WindowTool(), new RoomTool(), new DimensionTool(),
    new TextTool(), new StampTool(), new EraserTool(), new ArchLineTool(), new StairTool(), new ShapeTool(),
    new MeasureTool(),
  ].map((tool) => [tool.name, tool]));
  private activeTool: BaseTool = this.tools.get('select')!;

  setActiveTool(name: ToolType): void {
    const next = this.tools.get(name);
    if (!next || next === this.activeTool) return;
    this.activeTool.onDeactivate();
    this.activeTool = next;
    next.onActivate();
  }

  getActiveTool(): BaseTool {
    return this.activeTool;
  }

  onMouseDown(world: Point, screen: Point, event: MouseEvent): void {
    this.activeTool.onMouseDown(world, screen, event);
  }

  onMouseMove(world: Point, screen: Point, event: MouseEvent): void {
    this.activeTool.onMouseMove(world, screen, event);
  }

  onMouseUp(world: Point, screen: Point, event: MouseEvent): void {
    this.activeTool.onMouseUp(world, screen, event);
  }

  onDoubleClick(world: Point, screen: Point, event: MouseEvent): void {
    this.activeTool.onDoubleClick(world, screen, event);
  }

  onKeyDown(event: KeyboardEvent): boolean {
    return this.activeTool.onKeyDown(event);
  }

  onContextMenu(world: Point): void {
    this.activeTool.onContextMenu(world);
  }

  touchAction(world: Point): 'aim' | 'draw' | 'tap' {
    return this.activeTool.touchAction(world);
  }

  onLeave(): void {
    this.activeTool.onLeave();
  }

  finish(): boolean {
    return this.activeTool.finish();
  }

  cancel(): boolean {
    return this.activeTool.cancel();
  }

  getCursor(): string { return this.activeTool.getCursor(); }
  getPreview(): ToolPreview | null { return this.activeTool.getPreview(); }
  getSnap(): SnapHit | null { return this.activeTool.getSnap(); }
  getReadout(): Readout | null { return this.activeTool.getReadout(); }
}

export const toolManager = new ToolManager();

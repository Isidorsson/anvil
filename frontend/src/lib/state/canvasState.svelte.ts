// World coordinates: every terminal lives at a position on an infinite plane.
// The viewport translates that plane into pixels visible inside the window.
// `zoom` only affects fontSize on xterm tiles — we NEVER apply CSS scale to
// the tile wrapper, because xterm.js measures char size via
// getBoundingClientRect() (xterm bug #2488) and goes blurry on devicePixelRatio
// mismatches.

export type TerminalId = string;

export interface TerminalTileState {
  id: TerminalId;
  name: string;
  shell: string;
  /** world-space top-left, in pixels at zoom 1 */
  x: number;
  y: number;
  /** size in pixels at zoom 1 */
  width: number;
  height: number;
  /** stacking order — higher wins. Bumped on focus / drag-start. */
  zIndex: number;
}

export interface Viewport {
  /** world-space coords of the canvas origin */
  x: number;
  y: number;
  /** 1 = native size; below 1 shrinks (zoomed out), above 1 enlarges */
  zoom: number;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;

function clampZoom(z: number): number {
  if (z < MIN_ZOOM) return MIN_ZOOM;
  if (z > MAX_ZOOM) return MAX_ZOOM;
  return z;
}

class CanvasStore {
  viewport = $state<Viewport>({ x: 0, y: 0, zoom: 1 });
  // Array, not Map — Svelte 5 deep-proxies arrays + plain objects so mutating
  // `tile.x` during a drag triggers a re-render of that one tile's style.
  // A Map wrapped in $state only reacts to set/delete at the Map level, so
  // deep mutations (the hot path during drag) silently no-op.
  terminals = $state<TerminalTileState[]>([]);
  selectedId = $state<TerminalId | null>(null);
  /** Monotonic counter for z-index assignment. */
  private zCounter = 0;

  /** Allocates the next z-index. Use when adding a new tile. */
  nextZ(): number {
    this.zCounter += 1;
    return this.zCounter;
  }

  /** Raise a tile to the top of the stack. */
  bringToFront(id: TerminalId): void {
    const tile = this.get(id);
    if (!tile) return;
    this.zCounter += 1;
    tile.zIndex = this.zCounter;
  }

  get list(): TerminalTileState[] {
    return this.terminals;
  }

  get(id: TerminalId): TerminalTileState | undefined {
    return this.terminals.find((t) => t.id === id);
  }

  addTerminal(tile: TerminalTileState): void {
    this.terminals.push(tile);
  }

  removeTerminal(id: TerminalId): void {
    const idx = this.terminals.findIndex((t) => t.id === id);
    if (idx < 0) return;
    this.terminals.splice(idx, 1);
    if (this.selectedId === id) this.selectedId = null;
  }

  /** Clear every terminal. Components unmount and their cleanup kills the
   * backing PTY, so we do not need to fire kill IPCs ourselves. */
  removeAll(): void {
    this.terminals.splice(0, this.terminals.length);
    this.selectedId = null;
  }

  moveTerminal(id: TerminalId, x: number, y: number): void {
    const tile = this.get(id);
    if (!tile) return;
    tile.x = x;
    tile.y = y;
  }

  renameTerminal(id: TerminalId, name: string): void {
    const tile = this.get(id);
    if (!tile) return;
    tile.name = name;
  }

  panBy(dx: number, dy: number): void {
    this.viewport.x += dx;
    this.viewport.y += dy;
  }

  /**
   * Zoom while keeping the world point under the cursor (anchor) stationary on
   * screen. The math: world_point = (screen - viewport) / zoom. After zoom,
   * we want the same world_point to map back to the same screen position.
   */
  zoomAt(anchorScreenX: number, anchorScreenY: number, deltaZoom: number): void {
    const oldZoom = this.viewport.zoom;
    const newZoom = clampZoom(oldZoom + deltaZoom);
    if (newZoom === oldZoom) return;

    const worldX = (anchorScreenX - this.viewport.x) / oldZoom;
    const worldY = (anchorScreenY - this.viewport.y) / oldZoom;

    this.viewport.zoom = newZoom;
    this.viewport.x = anchorScreenX - worldX * newZoom;
    this.viewport.y = anchorScreenY - worldY * newZoom;
  }

  /** Center the viewport on a terminal at the current zoom. */
  centerOn(id: TerminalId, viewWidth: number, viewHeight: number): void {
    const tile = this.get(id);
    if (!tile) return;
    const z = this.viewport.zoom;
    this.viewport.x = viewWidth / 2 - (tile.x + tile.width / 2) * z;
    this.viewport.y = viewHeight / 2 - (tile.y + tile.height / 2) * z;
    this.selectedId = id;
  }

  /** Screen-space pixel position for a world-space point at current zoom. */
  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: wx * this.viewport.zoom + this.viewport.x,
      y: wy * this.viewport.zoom + this.viewport.y
    };
  }

  /** Inverse of worldToScreen. */
  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.viewport.x) / this.viewport.zoom,
      y: (sy - this.viewport.y) / this.viewport.zoom
    };
  }
}

export const canvas = new CanvasStore();

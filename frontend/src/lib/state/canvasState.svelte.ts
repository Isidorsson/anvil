// World coordinates: every terminal lives at a position on an infinite plane.
// The viewport translates and scales that plane into pixels visible inside
// the window. We apply CSS scale to the world wrapper for the overview UX
// (minimap + zoom-out controls); xterm.js text renders blurry at non-1 zoom
// (xterm bug #2488), but legibility at low zoom isn't the goal — layout is.
// Tiles snap crisp again at zoom = 1.
//
// CanvasStore is instantiable: every canvas tab (the generic "Canvas" tab and
// each per-project canvas tab) owns its own store. `getCanvasStore(id)` is a
// module-level registry so cross-tab callers (e.g. ProjectCard spawning into a
// project's canvas) can reach a specific canvas without going through a Svelte
// component tree. Inside the canvas subtree, children read the active store
// via Svelte context (`getCanvasContext`), avoiding prop drilling through
// Canvas → world layer → TerminalTile.

import { getContext, setContext } from 'svelte';
import { killTerminal } from '../ipc/wails';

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

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 3;

function clampZoom(z: number): number {
  if (z < MIN_ZOOM) return MIN_ZOOM;
  if (z > MAX_ZOOM) return MAX_ZOOM;
  return z;
}

export class CanvasStore {
  /** Stable identifier for this canvas. Tab IDs use the same value. */
  readonly id: string;

  viewport = $state<Viewport>({ x: 0, y: 0, zoom: 1 });
  // Array, not Map — Svelte 5 deep-proxies arrays + plain objects so mutating
  // `tile.x` during a drag triggers a re-render of that one tile's style.
  // A Map wrapped in $state only reacts to set/delete at the Map level, so
  // deep mutations (the hot path during drag) silently no-op.
  terminals = $state<TerminalTileState[]>([]);
  /** Primary focus tile — used wherever exactly one "current" tile makes
   * sense (centerOn, palette focus). Kept distinct from `selectedIds` so
   * multi-select doesn't lose the user's most-recent click. Typically equals
   * the last-added member of selectedIds. */
  selectedId = $state<TerminalId | null>(null);
  /** Multi-select set. Header drags on any member move every member by the
   * same world-space delta. Independent of `selectedId` so adding a tile to
   * the selection doesn't have to also reassign the primary focus. */
  selectedIds = $state<Set<TerminalId>>(new Set());
  /** When set, exactly one tile is rendered fullscreen inside the canvas
   * viewport; other tiles are hidden until the maximize is cleared. Persists
   * across tab switches so users don't lose their zoomed view by Cmd-Tabbing. */
  maximizedId = $state<TerminalId | null>(null);
  /** Tile whose header should display the inline rename input. Lifted into
   * the store (rather than kept tile-local) so callers like F2 / palette
   * actions can request a rename without holding a component reference. */
  renamingTileId = $state<TerminalId | null>(null);
  /** Snap-to-grid size in world-space pixels. 0 disables snapping. Applied
   * on drag-move and resize so freshly-arranged tiles align cleanly. */
  snapGrid = $state<number>(0);
  /** Current size of the rendered canvas viewport in CSS pixels. Updated by
   * CanvasTab's ResizeObserver. Used as the default screen-space anchor for
   * fitAll/setZoom/centerOn so callers don't have to pipe it through. */
  viewWidth = $state(0);
  viewHeight = $state(0);
  /** Monotonic counter for z-index assignment. */
  private zCounter = 0;

  constructor(id: string) {
    this.id = id;
  }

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
    // Reassign instead of push: a new array reference guarantees that any
    // {#each canvas.list as ...} block reconciles cleanly. In-place mutation
    // of a $state-proxied array occasionally fails to re-render keyed each
    // blocks when the getter returns the same proxy reference each time.
    this.terminals = [...this.terminals, tile];
  }

  removeTerminal(id: TerminalId): void {
    if (!this.terminals.some((t) => t.id === id)) return;
    // Filter-reassign — see addTerminal comment.
    this.terminals = this.terminals.filter((t) => t.id !== id);
    if (this.selectedId === id) this.selectedId = null;
    if (this.maximizedId === id) this.maximizedId = null;
    if (this.renamingTileId === id) this.renamingTileId = null;
    if (this.selectedIds.has(id)) {
      const next = new Set(this.selectedIds);
      next.delete(id);
      this.selectedIds = next;
    }
  }

  /** Toggle the maximize state of a tile. Maximizing a different tile while
   * one is already maximized swaps the target (matches IDE "zoom editor"
   * behaviour where you can flip between fullscreen panes). */
  toggleMaximize(id: TerminalId): void {
    if (!this.get(id)) return;
    this.maximizedId = this.maximizedId === id ? null : id;
    if (this.maximizedId === id) {
      this.selectedId = id;
      this.bringToFront(id);
    }
  }

  /** Clear any active maximize. No-op when nothing is maximized. */
  clearMaximize(): void {
    this.maximizedId = null;
  }

  /** Begin (or cancel) an inline rename on a tile. Pass null to dismiss. */
  beginRename(id: TerminalId | null): void {
    if (id !== null && !this.get(id)) return;
    this.renamingTileId = id;
  }

  /** True if the tile is part of the multi-select set. */
  isSelected(id: TerminalId): boolean {
    return this.selectedIds.has(id);
  }

  /** Replace the selection with `id` alone (or extend it when `additive`).
   * Also bumps `selectedId` to point at the most-recent click so single-focus
   * consumers stay in sync. Reassigns the underlying Set to ensure Svelte
   * reactivity fires (mutating a $state Set in place does not re-run readers). */
  selectOne(id: TerminalId, additive = false): void {
    if (!this.get(id)) return;
    if (additive) {
      const next = new Set(this.selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      this.selectedIds = next;
      if (next.size === 0) this.selectedId = null;
      else this.selectedId = id;
    } else {
      this.selectedIds = new Set([id]);
      this.selectedId = id;
    }
  }

  /** Replace the selection with `ids` (rubber-band release). Empty input
   * clears. When additive, union with the existing selection. */
  selectMany(ids: Iterable<TerminalId>, additive = false): void {
    const valid = new Set<TerminalId>();
    for (const id of ids) if (this.get(id)) valid.add(id);
    if (additive) for (const id of this.selectedIds) valid.add(id);
    this.selectedIds = valid;
    // Pick the "highest" of the new set as primary so centerOn etc. work,
    // falling back to keeping the old primary if it survived.
    if (valid.size === 0) this.selectedId = null;
    else if (!this.selectedId || !valid.has(this.selectedId)) {
      this.selectedId = valid.values().next().value ?? null;
    }
  }

  clearSelection(): void {
    if (this.selectedIds.size === 0) return;
    this.selectedIds = new Set();
    this.selectedId = null;
  }

  /** Move every tile in `ids` by the same world-space delta. Used by group
   * drag; honours snap-to-grid by quantising the resulting position rather
   * than the delta so a small jiggle doesn't accumulate rounding error. */
  moveTiles(ids: Iterable<TerminalId>, dx: number, dy: number): void {
    for (const id of ids) {
      const tile = this.get(id);
      if (!tile) continue;
      tile.x = this.snap(tile.x + dx);
      tile.y = this.snap(tile.y + dy);
    }
  }

  /** Quantise a world-space coordinate to the active grid. No-op when
   * snap is disabled (grid = 0). */
  snap(v: number): number {
    const g = this.snapGrid;
    if (!g || g <= 0) return v;
    return Math.round(v / g) * g;
  }

  /** Clear every terminal. Components unmount and their cleanup kills the
   * backing PTY, but we also fire an explicit kill for every id as a safety
   * net so PTYs cannot leak if a child component fails to unmount cleanly. */
  removeAll(): void {
    const ids = this.terminals.map((t) => t.id);
    this.terminals = [];
    this.selectedId = null;
    for (const id of ids) void killTerminal(id);
  }

  moveTerminal(id: TerminalId, x: number, y: number): void {
    const tile = this.get(id);
    if (!tile) return;
    tile.x = x;
    tile.y = y;
  }

  /** Batch-apply a layout result. Each entry overwrites one tile's x/y and
   * optional width/height. Unknown ids are silently skipped so a layout
   * computed against a stale snapshot still applies what it can. */
  applyLayout(
    updates: Array<{ id: TerminalId; x: number; y: number; width?: number; height?: number }>
  ): void {
    for (const u of updates) {
      const tile = this.get(u.id);
      if (!tile) continue;
      tile.x = u.x;
      tile.y = u.y;
      if (u.width !== undefined) tile.width = u.width;
      if (u.height !== undefined) tile.height = u.height;
    }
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
  centerOn(id: TerminalId): void {
    const tile = this.get(id);
    if (!tile) return;
    const z = this.viewport.zoom;
    this.viewport.x = this.viewWidth / 2 - (tile.x + tile.width / 2) * z;
    this.viewport.y = this.viewHeight / 2 - (tile.y + tile.height / 2) * z;
    this.selectedId = id;
  }

  /** Center the viewport on a world point at the current zoom. */
  centerOnPoint(worldX: number, worldY: number): void {
    const z = this.viewport.zoom;
    this.viewport.x = this.viewWidth / 2 - worldX * z;
    this.viewport.y = this.viewHeight / 2 - worldY * z;
  }

  /** Set zoom directly, anchored on the viewport center so the visible scene
   * does not jump away from the user. */
  setZoom(newZoom: number): void {
    this.zoomAt(this.viewWidth / 2, this.viewHeight / 2, clampZoom(newZoom) - this.viewport.zoom);
  }

  /** Step zoom by a delta, anchored at viewport center. */
  zoomBy(delta: number): void {
    this.zoomAt(this.viewWidth / 2, this.viewHeight / 2, delta);
  }

  /** Reset to identity viewport. */
  resetView(): void {
    this.viewport.x = 0;
    this.viewport.y = 0;
    this.viewport.zoom = 1;
  }

  /** World-space AABB enclosing every tile. Returns null if no tiles. */
  worldBounds(): { x: number; y: number; width: number; height: number } | null {
    if (this.terminals.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const t of this.terminals) {
      if (t.x < minX) minX = t.x;
      if (t.y < minY) minY = t.y;
      if (t.x + t.width > maxX) maxX = t.x + t.width;
      if (t.y + t.height > maxY) maxY = t.y + t.height;
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  /** Fit every tile inside the viewport with padding (screen-space px). */
  fitAll(padding = 80): void {
    const b = this.worldBounds();
    if (!b || b.width === 0 || b.height === 0) {
      this.resetView();
      return;
    }
    const zx = (this.viewWidth - padding * 2) / b.width;
    const zy = (this.viewHeight - padding * 2) / b.height;
    const z = clampZoom(Math.min(zx, zy));
    this.viewport.zoom = z;
    this.viewport.x = this.viewWidth / 2 - (b.x + b.width / 2) * z;
    this.viewport.y = this.viewHeight / 2 - (b.y + b.height / 2) * z;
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

// Module-level registry. Stores outlive the components that render them — the
// pane for a tab can unmount on tab close, but the PTYs survive until the
// store is explicitly cleared. ProjectCard reaches a store across tabs via
// `getCanvasStore`, while components rendered inside a canvas pane prefer the
// context-based lookup below.
const stores = new Map<string, CanvasStore>();

/** Generic canvas tab id — the one in the default tabs bar. */
export const DEFAULT_CANVAS_ID = 'canvas';

/** Build the canvas tab/store id for a given project. */
export function projectCanvasId(projectId: string): string {
  return `canvas:${projectId}`;
}

/** Fetch (or lazily create) the store for a canvas id. */
export function getCanvasStore(id: string): CanvasStore {
  let s = stores.get(id);
  if (!s) {
    s = new CanvasStore(id);
    stores.set(id, s);
  }
  return s;
}

/** Tear down a canvas: kill every PTY, drop the store from the registry.
 * Called when a canvas tab closes — closing a tab should not leave processes
 * running invisibly in the background. */
export function disposeCanvasStore(id: string): void {
  const s = stores.get(id);
  if (!s) return;
  s.removeAll();
  stores.delete(id);
}

// Svelte context plumbing. CanvasTab calls setCanvasContext on mount; every
// child anywhere below (Canvas, Sidebar, TerminalTile, Minimap, CanvasControls)
// reads via getCanvasContext.
const CANVAS_CONTEXT_KEY = Symbol('anvil:canvas-store');

export function setCanvasContext(store: CanvasStore): void {
  setContext(CANVAS_CONTEXT_KEY, store);
}

export function getCanvasContext(): CanvasStore {
  const s = getContext<CanvasStore | undefined>(CANVAS_CONTEXT_KEY);
  if (!s) {
    throw new Error('canvas context missing — component must be rendered inside CanvasTab');
  }
  return s;
}

// Cross-tab terminal-spawn operations. The Projects tab needs to drop a new
// terminal onto the Canvas tab without depending on Canvas DOM internals, so
// the spawn logic lives here, free of any component coupling.
//
// CanvasTab.svelte registers the live viewport dimensions on mount so the new
// tile lands at the visible center.

import { canvas } from '../state/canvasState.svelte';
import { tabs } from '../state/tabsState.svelte';
import { spawn, listShells, type ShellInfo } from '../ipc/wails';

const TILE_WIDTH = 640;
const TILE_HEIGHT = 400;
const TILE_GAP = 40;

class CanvasOps {
  /** Updated by the Canvas tab on mount/resize. Used to place new tiles. */
  viewWidth = $state(0);
  viewHeight = $state(0);

  private shells: ShellInfo[] | null = null;
  private shellsPromise: Promise<ShellInfo[]> | null = null;
  private spawnSeq = 1;

  /** Cache the shell list once per session. Detection hits the filesystem. */
  async loadShells(): Promise<ShellInfo[]> {
    if (this.shells) return this.shells;
    if (!this.shellsPromise) {
      this.shellsPromise = listShells().then((s) => {
        this.shells = s;
        return s;
      });
    }
    return this.shellsPromise;
  }

  /** Spawn a tile in world space at the given top-left coords. */
  async spawnAt(worldX: number, worldY: number, cwd?: string): Promise<void> {
    const shells = await this.loadShells().catch(() => [] as ShellInfo[]);
    const shell = shells[0];
    try {
      const res = await spawn({
        shell: shell?.path,
        args: shell?.args ?? undefined,
        cwd,
        cols: 80,
        rows: 24
      });
      const label = shell?.label ?? `term ${this.spawnSeq}`;
      canvas.addTerminal({
        id: res.id,
        name: `${label} #${this.spawnSeq++}`,
        shell: res.shell,
        x: worldX,
        y: worldY,
        width: TILE_WIDTH,
        height: TILE_HEIGHT,
        zIndex: canvas.nextZ()
      });
      canvas.selectedId = res.id;
    } catch (err) {
      console.error('spawn failed', err);
    }
  }

  /** Spawn a tile at the visible viewport center, with cascade offset so
   * back-to-back spawns don't stack. */
  spawnAtCenter(cwd?: string): Promise<void> {
    const world = canvas.screenToWorld(this.viewWidth / 2, this.viewHeight / 2);
    const offset = (canvas.list.length % 6) * TILE_GAP;
    return this.spawnAt(world.x - TILE_WIDTH / 2 + offset, world.y - TILE_HEIGHT / 2 + offset, cwd);
  }

  /** Switch to the Canvas tab (opening it if closed) then spawn there. */
  async openTerminalInCwd(cwd: string): Promise<void> {
    tabs.openKind('canvas');
    // Wait one tick so the Canvas tab pane is visible and the ResizeObserver
    // has populated viewWidth/viewHeight before we compute the center.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await this.spawnAtCenter(cwd);
  }
}

export const canvasOps = new CanvasOps();

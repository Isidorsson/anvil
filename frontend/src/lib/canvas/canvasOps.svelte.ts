// Cross-tab terminal-spawn operations. The Projects tab needs to drop a new
// terminal onto the Canvas tab without depending on Canvas DOM internals, so
// the spawn logic lives here, free of any component coupling.
//
// CanvasTab.svelte registers the live viewport dimensions on mount so the new
// tile lands at the visible center.

import { canvas } from '../state/canvasState.svelte';
import { tabs } from '../state/tabsState.svelte';
import { projectsStore } from '../state/projectsState.svelte';
import { spawn, listShells, writeToTerminal, type ShellInfo } from '../ipc/wails';

const TILE_WIDTH = 640;
const TILE_HEIGHT = 400;
const TILE_GAP = 40;

interface SpawnOpts {
  cwd?: string;
  /** Optional command to send into the shell once it's ready. Newline added. */
  initCommand?: string;
  /** Explicit shell ID override. Falls back to settings.defaultShell, then
   * the first detected shell. */
  shellId?: string;
}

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

  /** Resolve a shell from explicit id → settings.defaultShell → first detected. */
  private pickShell(shells: ShellInfo[], explicitId?: string): ShellInfo | undefined {
    const desired = explicitId || projectsStore.settings.defaultShell || '';
    if (desired) {
      const match = shells.find((s) => s.id === desired);
      if (match) return match;
    }
    return shells[0];
  }

  /** Spawn a tile in world space at the given top-left coords. Returns the
   * new PTY id, or null if spawn failed. */
  async spawnAt(worldX: number, worldY: number, opts: SpawnOpts = {}): Promise<string | null> {
    const shells = await this.loadShells().catch(() => [] as ShellInfo[]);
    const shell = this.pickShell(shells, opts.shellId);
    // If the caller didn't pin a cwd, fall back to the pinned project's path so
    // sidebar-spawned terminals land in the user's working folder instead of
    // wherever the app binary was launched. Empty here → backend then falls
    // back to the user's home dir.
    const cwd = opts.cwd ?? projectsStore.activeProject?.path;
    try {
      const res = await spawn({
        shell: shell?.path,
        args: shell?.args ?? undefined,
        cwd,
        cols: 80,
        rows: 24
      });
      // Keep the sidebar label tight so the close-button (X) stays in reach
      // even on the narrow 240px aside. Full shell label is still shown as the
      // muted suffix in the row, so info is not lost.
      const short = shell?.id ?? 'term';
      canvas.addTerminal({
        id: res.id,
        name: `${short} #${this.spawnSeq++}`,
        shell: res.shell,
        x: worldX,
        y: worldY,
        width: TILE_WIDTH,
        height: TILE_HEIGHT,
        zIndex: canvas.nextZ()
      });
      canvas.selectedId = res.id;
      if (opts.initCommand) {
        this.sendOnceReady(res.id, opts.initCommand);
      }
      return res.id;
    } catch (err) {
      console.error('spawn failed', err);
      return null;
    }
  }

  /** Spawn a tile at the visible viewport center, with cascade offset so
   * back-to-back spawns don't stack. */
  spawnAtCenter(opts: SpawnOpts = {}): Promise<string | null> {
    const world = canvas.screenToWorld(this.viewWidth / 2, this.viewHeight / 2);
    const offset = (canvas.list.length % 6) * TILE_GAP;
    return this.spawnAt(
      world.x - TILE_WIDTH / 2 + offset,
      world.y - TILE_HEIGHT / 2 + offset,
      opts
    );
  }

  /** Switch to the Canvas tab (opening it if closed) then spawn there. */
  async openTerminalInCwd(cwd: string): Promise<void> {
    tabs.openKind('canvas');
    // Wait one tick so the Canvas tab pane is visible and the ResizeObserver
    // has populated viewWidth/viewHeight before we compute the center.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await this.spawnAtCenter({ cwd });
  }

  /** Spawn a terminal in cwd and run a command in it once the shell is ready. */
  async openTerminalWithCommand(cwd: string, command: string): Promise<void> {
    tabs.openKind('canvas');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await this.spawnAtCenter({ cwd, initCommand: command });
  }

  /**
   * Wait until the new PTY emits its first output (shell prompt has drawn),
   * then send the command. Without this guard the keystrokes race the shell
   * init and either get swallowed or hit cmd.exe before PowerShell takes over.
   * 150ms post-first-byte buffer gives PowerShell time to finish its banner.
   */
  private sendOnceReady(id: string, command: string): void {
    const rt = window.runtime;
    if (!rt) return;
    let fired = false;
    const off = rt.EventsOn(`pty:${id}:data`, () => {
      if (fired) return;
      fired = true;
      off();
      setTimeout(() => {
        const bytes = new TextEncoder().encode(command + '\r');
        void writeToTerminal(id, bytes);
      }, 150);
    });
    // Hard cap: if no output arrives in 2s, send anyway so a quiet shell
    // (e.g. configured prompt suppressed) still runs the command.
    setTimeout(() => {
      if (fired) return;
      fired = true;
      off();
      const bytes = new TextEncoder().encode(command + '\r');
      void writeToTerminal(id, bytes);
    }, 2000);
  }
}

export const canvasOps = new CanvasOps();

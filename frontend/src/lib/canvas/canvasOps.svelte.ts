// Cross-tab terminal-spawn operations. Components on the Projects tab need to
// drop a new terminal onto a *specific* canvas tab (the per-project one) and
// trigger that tab to focus without depending on its DOM. The spawn logic
// here is canvas-agnostic — every entry point takes a canvas id and operates
// on whichever store that id resolves to.

import { DEFAULT_CANVAS_ID, getCanvasStore, projectCanvasId } from '../state/canvasState.svelte';
import { tabs } from '../state/tabsState.svelte';
import { projectsStore } from '../state/projectsState.svelte';
import {
  spawn,
  listShells,
  writeToTerminal,
  type ShellInfo,
  type Project
} from '../ipc/wails';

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

// Module-level state. The shell list is cached app-wide because detection
// hits the filesystem, and the spawn sequence is a global counter so tile
// labels stay unique across canvases.
let shellsCache: ShellInfo[] | null = null;
let shellsPromise: Promise<ShellInfo[]> | null = null;
let spawnSeq = 1;

export async function loadShells(): Promise<ShellInfo[]> {
  if (shellsCache) return shellsCache;
  if (!shellsPromise) {
    shellsPromise = listShells().then((s) => {
      shellsCache = s;
      return s;
    });
  }
  return shellsPromise;
}

/** Resolve a shell from explicit id → settings.defaultShell → first detected. */
function pickShell(shells: ShellInfo[], explicitId?: string): ShellInfo | undefined {
  const desired = explicitId || projectsStore.settings.defaultShell || '';
  if (desired) {
    const match = shells.find((s) => s.id === desired);
    if (match) return match;
  }
  return shells[0];
}

/** Spawn a tile in world space at the given top-left coords inside `canvasId`.
 * Returns the new PTY id, or null if spawn failed. */
export async function spawnAt(
  canvasId: string,
  worldX: number,
  worldY: number,
  opts: SpawnOpts = {}
): Promise<string | null> {
  const store = getCanvasStore(canvasId);
  const shells = await loadShells().catch(() => [] as ShellInfo[]);
  const shell = pickShell(shells, opts.shellId);
  // If the caller didn't pin a cwd, fall back to the active project's path so
  // sidebar-spawned terminals land in the user's working folder instead of
  // wherever the app binary was launched. Empty here → backend then falls back
  // to the user's home dir.
  const cwd = opts.cwd ?? projectsStore.activeProject?.path;
  try {
    const res = await spawn({
      shell: shell?.path,
      args: shell?.args ?? undefined,
      cwd,
      cols: 80,
      rows: 24
    });
    const short = shell?.id ?? 'term';
    store.addTerminal({
      id: res.id,
      name: `${short} #${spawnSeq++}`,
      shell: res.shell,
      x: worldX,
      y: worldY,
      width: TILE_WIDTH,
      height: TILE_HEIGHT,
      zIndex: store.nextZ()
    });
    store.selectedId = res.id;
    if (opts.initCommand) sendOnceReady(res.id, opts.initCommand);
    return res.id;
  } catch (err) {
    console.error('spawn failed', err);
    return null;
  }
}

/** Spawn a tile at the visible viewport center of `canvasId`, with a cascade
 * offset so back-to-back spawns don't stack on top of each other. */
export function spawnAtCenter(canvasId: string, opts: SpawnOpts = {}): Promise<string | null> {
  const store = getCanvasStore(canvasId);
  const world = store.screenToWorld(store.viewWidth / 2, store.viewHeight / 2);
  const offset = (store.list.length % 6) * TILE_GAP;
  return spawnAt(
    canvasId,
    world.x - TILE_WIDTH / 2 + offset,
    world.y - TILE_HEIGHT / 2 + offset,
    opts
  );
}

/** Open (or focus) a project's dedicated canvas tab and spawn a terminal in
 * its cwd. Used by ProjectCard's "open terminal" action. */
export async function openTerminalForProject(project: Project): Promise<void> {
  tabs.openCanvasForProject(project.id, project.name);
  // Wait one tick so the canvas pane is visible and the new store has
  // received its first viewWidth/viewHeight update from the ResizeObserver in
  // CanvasTab before we compute the center.
  await nextFrame();
  await spawnAtCenter(projectCanvasId(project.id), { cwd: project.path });
}

/** Same as openTerminalForProject but immediately runs `command` once the
 * shell is ready. Powers the per-card saved-command buttons. */
export async function runCommandForProject(project: Project, command: string): Promise<void> {
  tabs.openCanvasForProject(project.id, project.name);
  await nextFrame();
  await spawnAtCenter(projectCanvasId(project.id), {
    cwd: project.path,
    initCommand: command
  });
}

/** Spawn into the generic Canvas tab — used by the sidebar's "+" button when
 * the user is not acting on a specific project. */
export async function spawnInDefaultCanvas(opts: SpawnOpts = {}): Promise<string | null> {
  tabs.openKind('canvas');
  await nextFrame();
  return spawnAtCenter(DEFAULT_CANVAS_ID, opts);
}

function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Wait until the new PTY emits its first output (shell prompt has drawn),
 * then send the command. Without this guard the keystrokes race the shell
 * init and either get swallowed or hit cmd.exe before PowerShell takes over.
 * 150ms post-first-byte buffer gives PowerShell time to finish its banner.
 */
function sendOnceReady(id: string, command: string): void {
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

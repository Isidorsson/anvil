// Typed wrapper around the Wails generated bindings. The bindings live in
// `frontend/wailsjs/go/ipc/API.js` and are regenerated every time
// `wails dev` or `wails build` runs after changes to the bound struct.
//
// We import lazily through `window` so this file does not break TypeScript
// before the first `wails dev` run has generated those files.

export interface ShellInfo {
  id: string;
  label: string;
  path: string;
  args: string[] | null;
}

export interface SpawnRequest {
  shell?: string;
  args?: string[];
  cwd?: string;
  cols?: number;
  rows?: number;
}

export interface SpawnResponse {
  id: string;
  shell: string;
}

export interface ProjectCommand {
  id: string;
  label: string;
  cmd: string;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  createdAt: number;
  url?: string;
  commands?: ProjectCommand[];
}

export interface Settings {
  editorCommand: string;
  /** Shell ID (from ShellInfo.id) used for new terminals. Empty = first detected. */
  defaultShell?: string;
  /** Project ID whose path is used as the cwd for sidebar-spawned terminals.
   * Empty = fall back to the user's home dir. */
  activeProjectId?: string;
  /** Per-action keybinding overrides, keyed by action id. Values are KeySpec
   * strings (see lib/keybindings/specs.ts). Missing entry = default. Empty
   * string entry = explicitly unbound. */
  keybindings?: Record<string, string>;
}

type WailsBindings = {
  Spawn(req: SpawnRequest): Promise<SpawnResponse>;
  WriteToTerminal(id: string, dataB64: string): Promise<void>;
  ResizeTerminal(id: string, cols: number, rows: number): Promise<void>;
  KillTerminal(id: string): Promise<void>;
  ListShells(): Promise<ShellInfo[]>;
  ListProjects(): Promise<Project[]>;
  AddProject(name: string, path: string): Promise<Project>;
  RemoveProject(id: string): Promise<void>;
  RenameProject(id: string, name: string): Promise<void>;
  ReorderProjects(ids: string[]): Promise<void>;
  GetSettings(): Promise<Settings>;
  UpdateSettings(s: Settings): Promise<void>;
  OpenInEditor(id: string): Promise<void>;
  RevealInExplorer(id: string): Promise<void>;
  PickDirectory(): Promise<string>;
  SetProjectURL(id: string, url: string): Promise<void>;
  SetProjectCommands(id: string, cmds: ProjectCommand[]): Promise<void>;
  OpenProjectURL(id: string): Promise<void>;
};

declare global {
  interface Window {
    go?: {
      ipc?: {
        API?: WailsBindings;
      };
    };
    runtime?: {
      EventsOn(name: string, fn: (payload: unknown) => void): () => void;
      EventsOff(name: string): void;
      EventsEmit(name: string, ...args: unknown[]): void;
      OnFileDrop(
        cb: (x: number, y: number, paths: string[]) => void,
        useDropTarget?: boolean
      ): void;
      OnFileDropOff?(): void;
    };
  }
}

function api(): WailsBindings {
  const bound = window.go?.ipc?.API;
  if (!bound) {
    throw new Error(
      'Wails bindings not ready. Run `wails dev` to generate frontend/wailsjs.'
    );
  }
  return bound;
}

export function spawn(req: SpawnRequest): Promise<SpawnResponse> {
  return api().Spawn(req);
}

export function writeToTerminal(id: string, data: Uint8Array): Promise<void> {
  return api().WriteToTerminal(id, encodeBase64(data));
}

export function resizeTerminal(id: string, cols: number, rows: number): Promise<void> {
  return api().ResizeTerminal(id, cols, rows);
}

export function killTerminal(id: string): Promise<void> {
  return api().KillTerminal(id);
}

export function listShells(): Promise<ShellInfo[]> {
  return api().ListShells();
}

export function listProjects(): Promise<Project[]> {
  return api().ListProjects();
}

export function addProject(name: string, path: string): Promise<Project> {
  return api().AddProject(name, path);
}

export function removeProject(id: string): Promise<void> {
  return api().RemoveProject(id);
}

export function renameProject(id: string, name: string): Promise<void> {
  return api().RenameProject(id, name);
}

export function reorderProjects(ids: string[]): Promise<void> {
  return api().ReorderProjects(ids);
}

export function getSettings(): Promise<Settings> {
  return api().GetSettings();
}

export function updateSettings(s: Settings): Promise<void> {
  return api().UpdateSettings(s);
}

export function openInEditor(id: string): Promise<void> {
  return api().OpenInEditor(id);
}

export function revealInExplorer(id: string): Promise<void> {
  return api().RevealInExplorer(id);
}

export function pickDirectory(): Promise<string> {
  return api().PickDirectory();
}

export function setProjectURL(id: string, url: string): Promise<void> {
  return api().SetProjectURL(id, url);
}

export function setProjectCommands(id: string, cmds: ProjectCommand[]): Promise<void> {
  return api().SetProjectCommands(id, cmds);
}

export function openProjectURL(id: string): Promise<void> {
  return api().OpenProjectURL(id);
}

/** Subscribes to native file-drop events. Wails delivers absolute OS paths
 * (which the browser DataTransfer API cannot, by design). The callback only
 * fires when the drop lands on an element marked with `--wails-drop-target:
 * drop` — so consumers must apply that style to their drop zone. */
export function subscribeFileDrop(
  cb: (x: number, y: number, paths: string[]) => void
): () => void {
  const rt = window.runtime;
  if (!rt) {
    // Surface no-op rather than throw — keeps the dev experience sane before
    // wailsjs has been generated.
    return () => {};
  }
  rt.OnFileDrop(cb, true);
  return () => rt.OnFileDropOff?.();
}

export interface PtyDataEvent {
  data: string;
}

export interface PtyExitEvent {
  error?: string;
}

/** Subscribes to PTY data + exit for a single terminal. Returns an unsubscribe. */
export function subscribePty(
  id: string,
  onData: (bytes: Uint8Array) => void,
  onExit: (error: string | undefined) => void
): () => void {
  const rt = window.runtime;
  if (!rt) throw new Error('Wails runtime not ready.');
  const offData = rt.EventsOn(`pty:${id}:data`, (payload) => {
    const ev = payload as PtyDataEvent;
    onData(decodeBase64(ev.data));
  });
  const offExit = rt.EventsOn(`pty:${id}:exit`, (payload) => {
    const ev = payload as PtyExitEvent;
    onExit(ev.error);
  });
  return () => {
    offData();
    offExit();
  };
}

function encodeBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

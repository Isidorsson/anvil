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

export interface Project {
  id: string;
  name: string;
  path: string;
  createdAt: number;
}

export interface Settings {
  editorCommand: string;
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
  GetSettings(): Promise<Settings>;
  UpdateSettings(s: Settings): Promise<void>;
  OpenInEditor(id: string): Promise<void>;
  RevealInExplorer(id: string): Promise<void>;
  PickDirectory(): Promise<string>;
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

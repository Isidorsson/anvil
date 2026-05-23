// Top-level tab bar state. Tabs are dynamic — user can close any, reopen via
// the "+" menu, drag to reorder. The generic 'projects', 'canvas', 'settings'
// tabs are singletons keyed by their kind name. Per-project canvas tabs use
// `canvas:${projectId}` as their id and share the 'canvas' kind so dispatch
// in App.svelte stays the same.

import { DEFAULT_CANVAS_ID, disposeCanvasStore, projectCanvasId } from './canvasState.svelte';

export type TabKind = 'projects' | 'canvas' | 'settings';

export interface Tab {
  id: string;
  kind: TabKind;
  title: string;
}

const TAB_LABELS: Record<TabKind, string> = {
  projects: 'Projects',
  canvas: 'Canvas',
  settings: 'Settings'
};

function defaultTabs(): Tab[] {
  return [
    { id: 'projects', kind: 'projects', title: TAB_LABELS.projects },
    { id: DEFAULT_CANVAS_ID, kind: 'canvas', title: TAB_LABELS.canvas },
    { id: 'settings', kind: 'settings', title: TAB_LABELS.settings }
  ];
}

/** Cap on how many closed tabs we remember. Matches browser convention; old
 * entries fall off the bottom as new closes push onto the top. */
const CLOSED_HISTORY_LIMIT = 10;

/** Monotonic counter feeding new-canvas ids. Kept module-level so closing +
 * reopening doesn't recycle an id and accidentally collide with a still-alive
 * store somewhere. */
let newCanvasSeq = 0;

class TabsStore {
  tabs = $state<Tab[]>(defaultTabs());
  activeId = $state<string>('projects');
  /** LIFO stack of recently closed tabs. Reopen pops the top. */
  closedHistory = $state<Tab[]>([]);

  /** True if a tab with this id currently exists in the bar. */
  has(id: string): boolean {
    return this.tabs.some((t) => t.id === id);
  }

  focus(id: string): void {
    if (!this.has(id)) return;
    this.activeId = id;
  }

  /** Open a singleton tab by kind. Re-uses an existing tab if present so we
   * never spawn duplicate "Projects" tabs from the + menu. The generic Canvas
   * tab is also a singleton at id = DEFAULT_CANVAS_ID; per-project canvases
   * come in via openCanvasForProject. */
  openKind(kind: TabKind): void {
    const targetId = kind === 'canvas' ? DEFAULT_CANVAS_ID : kind;
    const existing = this.tabs.find((t) => t.id === targetId);
    if (existing) {
      this.activeId = existing.id;
      return;
    }
    const tab: Tab = { id: targetId, kind, title: TAB_LABELS[kind] };
    this.tabs = [...this.tabs, tab];
    this.activeId = tab.id;
  }

  /** Spawn a brand-new canvas tab independent of any project. Each call mints
   * a fresh id + title so users can keep several scratch canvases side-by-side.
   * Titles are editable inline once created. */
  openNewCanvas(): string {
    newCanvasSeq += 1;
    const id = `canvas:new:${newCanvasSeq}`;
    // Default name picks a unique number so "Canvas 2 / 3 / ..." reads sanely
    // in the tab strip. Users can rename to anything via double-click.
    const title = `Canvas ${newCanvasSeq + 1}`;
    this.tabs = [...this.tabs, { id, kind: 'canvas', title }];
    this.activeId = id;
    return id;
  }

  /** Rename any tab. No-op if id unknown. Mutates in place — Svelte 5's
   * $state deep proxy fires reactivity for the title change. */
  renameTab(id: string, title: string): void {
    const next = title.trim();
    if (!next) return;
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    tab.title = next;
    // Mirror the rename onto any history snapshot so a later reopen shows
    // the user's chosen label rather than the original.
    const histIdx = this.closedHistory.findIndex((t) => t.id === id);
    if (histIdx >= 0) this.closedHistory[histIdx].title = next;
  }

  /** Open (or focus) a canvas tab dedicated to a single project. Each project
   * gets its own canvas so terminals belonging to project A do not clutter
   * project B's workspace. Title shows the project's name. */
  openCanvasForProject(projectId: string, projectName: string): void {
    const id = projectCanvasId(projectId);
    const existing = this.tabs.find((t) => t.id === id);
    if (existing) {
      // Keep title in sync — projects can be renamed and the tab should follow.
      if (existing.title !== projectName) existing.title = projectName;
      this.activeId = id;
      return;
    }
    this.tabs = [...this.tabs, { id, kind: 'canvas', title: projectName }];
    this.activeId = id;
  }

  close(id: string): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const closing = this.tabs[idx];
    this.tabs = this.tabs.filter((t) => t.id !== id);
    // Closing a canvas tab tears down its store — terminals belong to that
    // canvas, and a tab the user explicitly closed should not leave PTYs
    // running in the background.
    if (closing.kind === 'canvas') disposeCanvasStore(closing.id);
    // Remember the close so Ctrl+Shift+T / the Recently-closed menu can
    // bring it back. Snapshot the tab — reopen reconstructs an identical
    // entry (project canvases come back empty because the store was nuked).
    this.pushClosed(closing);
    if (this.activeId !== id) return;
    // Picking the neighbor on close matches every IDE we've ever used.
    const next = this.tabs[idx] ?? this.tabs[idx - 1];
    this.activeId = next?.id ?? '';
  }

  /** Push a closed tab onto history, dedup by id, cap at limit. */
  private pushClosed(tab: Tab): void {
    const snapshot: Tab = { id: tab.id, kind: tab.kind, title: tab.title };
    const filtered = this.closedHistory.filter((t) => t.id !== tab.id);
    filtered.unshift(snapshot);
    this.closedHistory = filtered.slice(0, CLOSED_HISTORY_LIMIT);
  }

  /** Reopen the most-recently-closed tab. Returns true if anything happened.
   * Skips entries whose underlying object no longer exists (e.g. a project
   * canvas whose project was deleted while the tab was closed). */
  reopenLastClosed(): boolean {
    while (this.closedHistory.length > 0) {
      const next = this.closedHistory[0];
      this.closedHistory = this.closedHistory.slice(1);
      if (this.reopenSnapshot(next)) return true;
    }
    return false;
  }

  /** Reopen a specific entry from the history (the menu item flow). */
  reopenClosed(id: string): boolean {
    const entry = this.closedHistory.find((t) => t.id === id);
    if (!entry) return false;
    this.closedHistory = this.closedHistory.filter((t) => t.id !== id);
    return this.reopenSnapshot(entry);
  }

  private reopenSnapshot(tab: Tab): boolean {
    // No-op if a tab with this id was opened again through some other path
    // (e.g. ProjectCard re-opening the canvas) — just focus it.
    if (this.has(tab.id)) {
      this.activeId = tab.id;
      return true;
    }
    this.tabs = [...this.tabs, { id: tab.id, kind: tab.kind, title: tab.title }];
    this.activeId = tab.id;
    return true;
  }

  /** Drop a closed-history entry by id. Used when the entity backing the
   * snapshot disappears (project removed → its canvas tab can't reopen). */
  forgetClosed(id: string): void {
    this.closedHistory = this.closedHistory.filter((t) => t.id !== id);
  }

  reorder(fromIdx: number, toIdx: number): void {
    if (fromIdx === toIdx) return;
    if (fromIdx < 0 || fromIdx >= this.tabs.length) return;
    if (toIdx < 0 || toIdx > this.tabs.length) return;
    const next = [...this.tabs];
    const [moved] = next.splice(fromIdx, 1);
    // splice already shifted indices after the removal, so a drop after the
    // original position lands at toIdx - 1 in the shrunk array.
    const insertAt = toIdx > fromIdx ? toIdx - 1 : toIdx;
    next.splice(insertAt, 0, moved);
    this.tabs = next;
  }

  /** The list of singleton kinds NOT currently open — feeds the + menu. */
  closedSingletons(): TabKind[] {
    const singletonIds: Record<TabKind, string> = {
      projects: 'projects',
      canvas: DEFAULT_CANVAS_ID,
      settings: 'settings'
    };
    const open = new Set(this.tabs.map((t) => t.id));
    return (['projects', 'canvas', 'settings'] as TabKind[]).filter(
      (k) => !open.has(singletonIds[k])
    );
  }
}

export const tabs = new TabsStore();

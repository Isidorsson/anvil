// Top-level tab bar state. Tabs are dynamic — user can close any, reopen via
// the "+" menu, drag to reorder. Tab kinds are singletons today (one Projects
// tab, one Canvas tab, one Settings tab); we keep the data shape ready for
// future per-project tabs by tagging each tab with a discriminated `kind`.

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
    { id: 'canvas', kind: 'canvas', title: TAB_LABELS.canvas },
    { id: 'settings', kind: 'settings', title: TAB_LABELS.settings }
  ];
}

class TabsStore {
  tabs = $state<Tab[]>(defaultTabs());
  activeId = $state<string>('projects');

  /** True if a tab with this id currently exists in the bar. */
  has(id: string): boolean {
    return this.tabs.some((t) => t.id === id);
  }

  focus(id: string): void {
    if (!this.has(id)) return;
    this.activeId = id;
  }

  /** Open a singleton tab by kind. Re-uses an existing tab if present so we
   * never spawn duplicate "Projects" tabs from the + menu. */
  openKind(kind: TabKind): void {
    const existing = this.tabs.find((t) => t.kind === kind);
    if (existing) {
      this.activeId = existing.id;
      return;
    }
    const tab: Tab = { id: kind, kind, title: TAB_LABELS[kind] };
    this.tabs.push(tab);
    this.activeId = tab.id;
  }

  close(id: string): void {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    this.tabs.splice(idx, 1);
    if (this.activeId !== id) return;
    // Picking the neighbor on close matches every IDE we've ever used.
    const next = this.tabs[idx] ?? this.tabs[idx - 1];
    this.activeId = next?.id ?? '';
  }

  reorder(fromIdx: number, toIdx: number): void {
    if (fromIdx === toIdx) return;
    if (fromIdx < 0 || fromIdx >= this.tabs.length) return;
    if (toIdx < 0 || toIdx > this.tabs.length) return;
    const [moved] = this.tabs.splice(fromIdx, 1);
    // splice already shifted indices after the removal, so a drop after the
    // original position lands at toIdx - 1 in the shrunk array.
    const insertAt = toIdx > fromIdx ? toIdx - 1 : toIdx;
    this.tabs.splice(insertAt, 0, moved);
  }

  /** The list of singleton kinds NOT currently open — feeds the + menu. */
  closedSingletons(): TabKind[] {
    const open = new Set(this.tabs.filter((t) => t.kind).map((t) => t.kind));
    return (['projects', 'canvas', 'settings'] as TabKind[]).filter((k) => !open.has(k));
  }
}

export const tabs = new TabsStore();

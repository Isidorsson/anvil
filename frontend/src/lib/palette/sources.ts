// Builds the heterogeneous list of palette items from the live app state.
// Each open of the palette calls buildItems() afresh so renames/spawns/etc.
// since the last open are reflected without us subscribing to anything.

import type { Component } from 'svelte';
import {
  Code2,
  FolderKanban,
  FolderOpen,
  Globe,
  LayoutGrid,
  Play,
  Settings as SettingsIcon,
  TerminalSquare,
  PanelRightOpen,
  Plus,
  X
} from '@lucide/svelte';
import { tabs } from '../state/tabsState.svelte';
import { projectsStore } from '../state/projectsState.svelte';
import { getCanvasStore } from '../state/canvasState.svelte';
import { openInEditor, revealInExplorer, openProjectURL, type ShellInfo } from '../ipc/wails';
import {
  loadShells,
  openTerminalForProject,
  runCommandForProject,
  spawnInDefaultCanvas
} from '../canvas/canvasOps.svelte';

export type PaletteMode = 'all' | 'commands';

export interface PaletteItem {
  /** Stable-per-build id, used as the keyed each block's key. */
  id: string;
  label: string;
  detail?: string;
  /** Category badge text. Used for grouping the result list. */
  category:
    | 'Tab'
    | 'Project'
    | 'Command'
    | 'Terminal'
    | 'Shell'
    | 'Settings';
  icon?: Component;
  /** Extra text included in fuzzy match but not displayed. Useful for adding
   * aliases without cluttering the label. */
  keywords?: string;
  action: () => void | Promise<void>;
}

export function buildItems(mode: PaletteMode): PaletteItem[] {
  const items: PaletteItem[] = [];

  // --- Tabs -------------------------------------------------------------
  for (const tab of tabs.tabs) {
    items.push({
      id: `tab:${tab.id}`,
      label: `Focus ${tab.title}`,
      category: 'Tab',
      icon: tab.kind === 'projects' ? FolderKanban : tab.kind === 'settings' ? SettingsIcon : LayoutGrid,
      keywords: tab.id,
      action: () => tabs.focus(tab.id)
    });
  }

  // --- Projects ---------------------------------------------------------
  for (const p of projectsStore.projects) {
    items.push({
      id: `proj:open:${p.id}`,
      label: `Open project: ${p.name}`,
      detail: p.path,
      category: 'Project',
      icon: PanelRightOpen,
      keywords: p.path,
      action: () => tabs.openCanvasForProject(p.id, p.name)
    });
    items.push({
      id: `proj:editor:${p.id}`,
      label: `${p.name} → open in editor`,
      detail: projectsStore.settings.editorCommand,
      category: 'Project',
      icon: Code2,
      action: () => openInEditor(p.id)
    });
    items.push({
      id: `proj:term:${p.id}`,
      label: `${p.name} → new terminal in cwd`,
      detail: p.path,
      category: 'Project',
      icon: TerminalSquare,
      action: () => openTerminalForProject(p)
    });
    items.push({
      id: `proj:reveal:${p.id}`,
      label: `${p.name} → reveal in file manager`,
      detail: p.path,
      category: 'Project',
      icon: FolderOpen,
      action: () => revealInExplorer(p.id)
    });
    if (p.url) {
      items.push({
        id: `proj:url:${p.id}`,
        label: `${p.name} → open ${p.url}`,
        detail: p.url,
        category: 'Project',
        icon: Globe,
        action: () => openProjectURL(p.id)
      });
    }
    for (const cmd of p.commands ?? []) {
      items.push({
        id: `cmd:${p.id}:${cmd.id}`,
        label: `Run ${cmd.label} in ${p.name}`,
        detail: cmd.cmd,
        category: 'Command',
        icon: Play,
        keywords: `${cmd.cmd} ${p.path}`,
        action: () => runCommandForProject(p, cmd.cmd)
      });
    }
  }

  // --- Live terminals across every canvas -------------------------------
  for (const tab of tabs.tabs) {
    if (tab.kind !== 'canvas') continue;
    const store = getCanvasStore(tab.id);
    for (const tile of store.list) {
      items.push({
        id: `term:${tab.id}:${tile.id}`,
        label: `Focus terminal: ${tile.name}`,
        detail: `${tab.title} · ${tile.shell}`,
        category: 'Terminal',
        icon: TerminalSquare,
        action: () => {
          tabs.focus(tab.id);
          store.centerOn(tile.id);
          store.bringToFront(tile.id);
        }
      });
    }
  }

  // --- Shells (spawn in default canvas) ---------------------------------
  // Use whatever is in the cache. We don't await detection here — the palette
  // needs to render synchronously; the canvas tab's first mount already kicks
  // a load, and the cache hits ~immediately on subsequent opens.
  const shells = readShellsCache();
  for (const shell of shells) {
    items.push({
      id: `shell:${shell.id}`,
      label: `New terminal: ${shell.label}`,
      detail: shell.path,
      category: 'Shell',
      icon: Plus,
      action: async () => {
        await spawnInDefaultCanvas({ shellId: shell.id });
      }
    });
  }
  items.push({
    id: 'shell:default',
    label: 'New terminal (default shell)',
    category: 'Shell',
    icon: Plus,
    action: async () => {
      await spawnInDefaultCanvas();
    }
  });

  // --- Built-in tab toggles ---------------------------------------------
  items.push({
    id: 'open:projects',
    label: 'Open Projects view',
    category: 'Settings',
    icon: FolderKanban,
    action: () => tabs.openKind('projects')
  });
  items.push({
    id: 'open:settings',
    label: 'Open Settings',
    category: 'Settings',
    icon: SettingsIcon,
    action: () => tabs.openKind('settings')
  });
  items.push({
    id: 'open:canvas',
    label: 'Open Canvas',
    category: 'Settings',
    icon: LayoutGrid,
    action: () => tabs.openKind('canvas')
  });
  items.push({
    id: 'tab:new-canvas',
    label: 'New canvas tab',
    category: 'Settings',
    icon: Plus,
    action: () => {
      tabs.openNewCanvas();
    }
  });

  if (tabs.activeId) {
    const active = tabs.tabs.find((t) => t.id === tabs.activeId);
    if (active) {
      items.push({
        id: `tab:close:${active.id}`,
        label: `Close tab: ${active.title}`,
        category: 'Tab',
        icon: X,
        action: () => tabs.close(active.id)
      });
    }
  }

  // Bias the commands palette: filter to action-oriented items only so it
  // matches the user's intent when they hit Ctrl+Shift+P specifically.
  if (mode === 'commands') {
    return items.filter((i) => i.category === 'Command' || i.category === 'Shell' || i.category === 'Settings');
  }
  return items;
}

// We deliberately don't await loadShells here — palette open MUST be
// synchronous. canvasOps' loadShells fires on the first canvas mount, so by
// the time the user has interacted enough to want the palette, the cache is
// almost always populated. Fall back to empty on cold open; reopen reflects
// the resolved cache.
let shellsCacheLocal: ShellInfo[] = [];
void loadShells().then((s) => {
  shellsCacheLocal = s;
});
function readShellsCache(): ShellInfo[] {
  return shellsCacheLocal;
}

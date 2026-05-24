// Static registry of every rebindable action. Adding a feature that needs a
// shortcut means appending one entry here and registering a handler with the
// dispatcher — Settings discovers the action automatically.

export type ActionCategory = 'Palette' | 'Tabs' | 'Tile' | 'Canvas' | 'Terminal';

export interface ActionDef {
  id: string;
  label: string;
  description?: string;
  category: ActionCategory;
  /** Canonical string form of the default binding. Empty = no default (still
   * shown in Settings so the user can assign one). */
  defaultBinding: string;
}

export const ACTIONS: ActionDef[] = [
  // Palette
  {
    id: 'palette.open',
    label: 'Open command palette',
    description: 'Fuzzy-jump to projects, terminals, tabs, and saved commands.',
    category: 'Palette',
    defaultBinding: 'CmdOrCtrl+P'
  },
  {
    id: 'palette.openCommands',
    label: 'Open command palette (commands)',
    description: 'Same palette, biased to project commands and shell actions.',
    category: 'Palette',
    defaultBinding: 'CmdOrCtrl+Shift+P'
  },

  // Tabs
  { id: 'tab.new', label: 'New canvas tab', category: 'Tabs', defaultBinding: 'CmdOrCtrl+T' },
  // Default uses Shift+W to avoid clobbering bash's Ctrl+W = `unix-word-rubout`
  // when a terminal has focus. Users who never use that readline keybind can
  // rebind to plain Ctrl+W in Settings.
  { id: 'tab.close', label: 'Close active tab', category: 'Tabs', defaultBinding: 'CmdOrCtrl+Shift+W' },
  { id: 'tab.reopen', label: 'Reopen last closed tab', category: 'Tabs', defaultBinding: 'CmdOrCtrl+Shift+T' },
  { id: 'tab.next', label: 'Focus next tab', category: 'Tabs', defaultBinding: 'Ctrl+Tab' },
  { id: 'tab.prev', label: 'Focus previous tab', category: 'Tabs', defaultBinding: 'Ctrl+Shift+Tab' },
  ...Array.from({ length: 9 }, (_, i) => ({
    id: `tab.jump${i + 1}`,
    label: `Focus tab ${i + 1}`,
    category: 'Tabs' as const,
    defaultBinding: `CmdOrCtrl+${i + 1}`
  })),

  // Tile
  { id: 'tile.rename', label: 'Rename focused terminal', category: 'Tile', defaultBinding: 'F2' },
  { id: 'tile.maximize', label: 'Toggle maximize focused terminal', category: 'Tile', defaultBinding: 'F11' },
  { id: 'tile.exitMaximize', label: 'Exit maximize', category: 'Tile', defaultBinding: 'Escape' },

  // Canvas
  { id: 'canvas.zoomIn', label: 'Zoom in', category: 'Canvas', defaultBinding: 'CmdOrCtrl+=' },
  { id: 'canvas.zoomOut', label: 'Zoom out', category: 'Canvas', defaultBinding: 'CmdOrCtrl+-' },
  { id: 'canvas.zoomReset', label: 'Reset zoom', category: 'Canvas', defaultBinding: 'CmdOrCtrl+0' },
  { id: 'canvas.fitAll', label: 'Fit all terminals', category: 'Canvas', defaultBinding: 'CmdOrCtrl+Shift+F' },

  // Terminal
  { id: 'term.copy', label: 'Copy selection', category: 'Terminal', defaultBinding: 'Ctrl+Shift+C' },
  { id: 'term.paste', label: 'Paste clipboard', category: 'Terminal', defaultBinding: 'Ctrl+Shift+V' },
  { id: 'term.search', label: 'Search in terminal buffer', category: 'Terminal', defaultBinding: 'Ctrl+F' },
  { id: 'term.searchClose', label: 'Close terminal search', category: 'Terminal', defaultBinding: 'Escape' }
];

/** Lookup an action by id. Returns undefined for unknown ids — callers should
 * treat that as "feature removed in a newer build" and ignore. */
export function getAction(id: string): ActionDef | undefined {
  return ACTIONS.find((a) => a.id === id);
}

// Runtime keybinding store + dispatcher. One global instance hooks a single
// keydown listener on the window and fans out to per-action handlers — that
// keeps the App-level listener inventory at one entry no matter how many
// features register shortcuts.
//
// The store also owns the user-override map. Overrides live in
// projectsStore.settings.keybindings on disk; we mirror them here as $state so
// reading the effective binding for a given action is a synchronous lookup
// during rendering (Settings rows, palette hints, tooltips).

import { ACTIONS, getAction, type ActionDef } from './registry';
import { formatSpec, matchSpec, parseSpec, type KeySpec } from './specs';
import { projectsStore } from '../state/projectsState.svelte';

export type ActionHandler = (e: KeyboardEvent) => void | boolean;

/**
 * Build the runtime cache of action id → parsed spec from the persisted
 * overrides plus the static defaults. An empty-string override means the user
 * explicitly unbound the action; null is "no binding" too. Both surface to the
 * dispatcher as "skip this action".
 */
function effectiveBindings(overrides: Record<string, string>): Map<string, KeySpec | null> {
  const out = new Map<string, KeySpec | null>();
  for (const action of ACTIONS) {
    const raw = overrides[action.id];
    if (raw === '') {
      out.set(action.id, null);
      continue;
    }
    const source = raw ?? action.defaultBinding;
    out.set(action.id, source ? parseSpec(source) : null);
  }
  return out;
}

class KeybindingsStore {
  /** Per-action handler stacks. The top of the stack wins; this gives us the
   * "focused tile overrides global" pattern without explicit context plumbing —
   * a tile pushes its handler on mount and pops on unmount. */
  private handlers = new Map<string, ActionHandler[]>();
  private listenerInstalled = false;

  /** Mirror of projectsStore.settings.keybindings, rebuilt whenever the user
   * saves new overrides. Plain $state so derived bindings track it. */
  overrides = $state<Record<string, string>>({});
  bindings = $derived(effectiveBindings(this.overrides));

  /** Sync the in-memory overrides from persisted settings. Call once after the
   * settings load completes, then again after any save. */
  syncFromSettings(): void {
    const next = projectsStore.settings.keybindings ?? {};
    // Replace wholesale — $state proxies a fresh object, derived bindings
    // recompute on next read.
    this.overrides = { ...next };
  }

  /** Persist an override. Empty string = explicit unbind. */
  async setOverride(actionId: string, specString: string): Promise<void> {
    const action = getAction(actionId);
    if (!action) return;
    const next = { ...this.overrides };
    // Only store when the value diverges from the default — keeps settings.json
    // free of redundant entries that would silently break when defaults change.
    if (specString === action.defaultBinding) {
      delete next[actionId];
    } else {
      next[actionId] = specString;
    }
    this.overrides = next;
    await projectsStore.saveSettings({
      ...projectsStore.settings,
      keybindings: Object.keys(next).length > 0 ? next : undefined
    });
  }

  /** Drop the override for one action, returning it to its default binding. */
  resetOne(actionId: string): Promise<void> {
    return this.setOverride(actionId, getAction(actionId)?.defaultBinding ?? '');
  }

  /** Drop every override at once. */
  async resetAll(): Promise<void> {
    this.overrides = {};
    await projectsStore.saveSettings({
      ...projectsStore.settings,
      keybindings: undefined
    });
  }

  /** Effective spec for an action, or null if unbound. */
  effective(actionId: string): KeySpec | null {
    return this.bindings.get(actionId) ?? null;
  }

  /** Effective spec string (canonical form) for an action, or '' if unbound. */
  effectiveString(actionId: string): string {
    const raw = this.overrides[actionId];
    if (raw !== undefined) return raw;
    return getAction(actionId)?.defaultBinding ?? '';
  }

  /** Register an action handler. Returns an unsubscribe — call it in a Svelte
   * onMount cleanup or $effect teardown. */
  on(actionId: string, handler: ActionHandler): () => void {
    const stack = this.handlers.get(actionId) ?? [];
    stack.push(handler);
    this.handlers.set(actionId, stack);
    this.installListener();
    return () => {
      const s = this.handlers.get(actionId);
      if (!s) return;
      const idx = s.lastIndexOf(handler);
      if (idx >= 0) s.splice(idx, 1);
      if (s.length === 0) this.handlers.delete(actionId);
    };
  }

  /** Manually trigger an action's top handler. Returns true if any handler
   * fired and claimed the event (returning true or undefined). */
  trigger(actionId: string, e: KeyboardEvent): boolean {
    const stack = this.handlers.get(actionId);
    if (!stack || stack.length === 0) return false;
    const handler = stack[stack.length - 1];
    const result = handler(e);
    return result !== false;
  }

  /** Detect whether *any* OTHER action than `actionId` already uses `spec`. The
   * capture UI uses this to flag conflicts before saving. */
  conflictingAction(actionId: string, spec: KeySpec): ActionDef | null {
    for (const other of ACTIONS) {
      if (other.id === actionId) continue;
      const otherSpec = this.bindings.get(other.id);
      if (otherSpec && specsEqual(otherSpec, spec)) return other;
    }
    return null;
  }

  private installListener(): void {
    if (this.listenerInstalled) return;
    this.listenerInstalled = true;
    window.addEventListener('keydown', this.handleKeydown, { capture: true });
  }

  /** Capture-phase keydown — dispatches the first matching action whose
   * handler accepts the event. Walks the per-action handler stack top-down
   * because handlers can decline an event (returning `false`) when they
   * aren't the right target — e.g. an inactive canvas's tile.rename handler
   * declines so the active canvas's handler gets a turn. Bound as an arrow so
   * addEventListener gets a stable reference (useful if we ever need removal). */
  private handleKeydown = (e: KeyboardEvent) => {
    for (const action of ACTIONS) {
      const spec = this.bindings.get(action.id);
      if (!spec) continue;
      if (!matchSpec(spec, e)) continue;
      const stack = this.handlers.get(action.id);
      if (!stack || stack.length === 0) continue;
      let claimed = false;
      for (let i = stack.length - 1; i >= 0; i--) {
        const result = stack[i](e);
        if (result === false) continue;
        claimed = true;
        break;
      }
      if (!claimed) continue;
      // Default: claim the event so the browser does not pass Ctrl+W on to
      // the webview's "close window" path, etc.
      e.preventDefault();
      e.stopPropagation();
      return;
    }
  };
}

function specsEqual(a: KeySpec, b: KeySpec): boolean {
  return formatSpec(a) === formatSpec(b);
}

export const keybindings = new KeybindingsStore();

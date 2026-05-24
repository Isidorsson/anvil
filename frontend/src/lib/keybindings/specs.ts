// Keybinding spec: serialisable representation of a key combo plus the
// helpers that bridge KeyboardEvent ↔ string. The store, capture UI, and
// dispatcher all share these primitives so a binding round-trips losslessly
// between settings.json and a live KeyboardEvent.

export interface KeySpec {
  /** Normalised primary key. Letters/digits uppercased ("P", "0"). Symbols
   * stored as the literal `event.key` value ("/", "=", "+"). Named keys keep
   * their event.key spelling ("Escape", "Tab", "F2", "ArrowUp", "Space"). */
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  meta?: boolean;
  /** When true, the spec matches if EITHER Ctrl or Meta is held — covers the
   * "Ctrl on Windows/Linux, Cmd on macOS" convention without forcing the user
   * to author two separate bindings. Mutually exclusive with explicit ctrl/meta. */
  cmdOrCtrl?: boolean;
}

const NAMED_KEY_DISPLAY: Record<string, string> = {
  ' ': 'Space',
  Space: 'Space',
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Del'
};

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

/** Build a spec from a live KeyboardEvent. Returns null when the event is a
 * modifier-only press — caller should keep waiting for the real key. */
export function specFromEvent(e: KeyboardEvent): KeySpec | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  return {
    key: normaliseKey(e.key),
    ctrl: e.ctrlKey || undefined,
    shift: e.shiftKey || undefined,
    alt: e.altKey || undefined,
    meta: e.metaKey || undefined
  };
}

/** Test whether a stored spec matches a live event. Modifier exclusivity is
 * enforced: a spec without `shift` won't fire when Shift is held. */
export function matchSpec(spec: KeySpec, e: KeyboardEvent): boolean {
  if (MODIFIER_KEYS.has(e.key)) return false;
  if (normaliseKey(e.key) !== spec.key) return false;
  if (!!spec.shift !== e.shiftKey) return false;
  if (!!spec.alt !== e.altKey) return false;
  if (spec.cmdOrCtrl) {
    if (!(e.ctrlKey || e.metaKey)) return false;
  } else {
    if (!!spec.ctrl !== e.ctrlKey) return false;
    if (!!spec.meta !== e.metaKey) return false;
  }
  return true;
}

/** Parse the canonical string form ("CmdOrCtrl+Shift+P") back into a spec.
 * Returns null on malformed input so a corrupt settings.json entry falls back
 * to the default binding rather than crashing the dispatcher. */
export function parseSpec(s: string): KeySpec | null {
  if (!s) return null;
  const parts = s.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const out: KeySpec = { key: '' };
  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    const tok = parts[i];
    const low = tok.toLowerCase();
    if (!isLast) {
      if (low === 'ctrl' || low === 'control') out.ctrl = true;
      else if (low === 'shift') out.shift = true;
      else if (low === 'alt' || low === 'option') out.alt = true;
      else if (low === 'meta' || low === 'cmd' || low === 'command' || low === 'super' || low === 'win') out.meta = true;
      else if (low === 'cmdorctrl' || low === 'mod') out.cmdOrCtrl = true;
      else return null;
    } else {
      out.key = normaliseKey(tok);
    }
  }
  if (!out.key) return null;
  if (out.cmdOrCtrl && (out.ctrl || out.meta)) return null;
  return out;
}

/** Canonical string form used in settings.json and as the menu accelerator. */
export function formatSpec(spec: KeySpec): string {
  const parts: string[] = [];
  if (spec.cmdOrCtrl) parts.push('CmdOrCtrl');
  if (spec.ctrl) parts.push('Ctrl');
  if (spec.meta) parts.push('Meta');
  if (spec.alt) parts.push('Alt');
  if (spec.shift) parts.push('Shift');
  parts.push(spec.key);
  return parts.join('+');
}

/** Human-friendly form for the Settings UI and tooltips. Uses arrow glyphs and
 * collapses "CmdOrCtrl" to "Ctrl" so the label stays compact on the dominant
 * Windows/Linux build. */
export function displaySpec(spec: KeySpec): string {
  const parts: string[] = [];
  if (spec.cmdOrCtrl) parts.push('Ctrl');
  if (spec.ctrl) parts.push('Ctrl');
  if (spec.meta) parts.push('Cmd');
  if (spec.alt) parts.push('Alt');
  if (spec.shift) parts.push('Shift');
  parts.push(NAMED_KEY_DISPLAY[spec.key] ?? spec.key);
  return parts.join('+');
}

function normaliseKey(k: string): string {
  if (k === ' ') return 'Space';
  if (k.length === 1) return k.toUpperCase();
  return k;
}

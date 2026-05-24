import { Terminal, type ITerminalOptions } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { CanvasAddon } from '@xterm/addon-canvas';
import { SearchAddon, type ISearchOptions } from '@xterm/addon-search';

// CRITICAL: instances returned by createXterm() must NEVER be wrapped in
// Svelte 5 `$state(...)`. The Terminal class relies on internal getters that
// Proxy wrapping silently breaks (cursor disappears, char measurement returns
// NaN). Keep the handle in a plain `let` inside onMount.

const DEFAULT_OPTIONS: ITerminalOptions = {
  fontFamily: 'ui-monospace, Cascadia Mono, JetBrains Mono, Menlo, Consolas, monospace',
  fontSize: 13,
  lineHeight: 1.2,
  cursorBlink: true,
  cursorStyle: 'bar',
  scrollback: 5000,
  allowProposedApi: true,
  theme: {
    background: '#0d1117',
    foreground: '#e6edf3',
    cursor: '#58a6ff',
    selectionBackground: '#264f78'
  }
};

export interface XtermHandle {
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  /** Tear down everything: dispose Terminal, disconnect observers. */
  dispose(): void;
  /**
   * Resize PTY to match the current container size. Debounced internally to
   * 50ms — ConPTY drops bytes if you spam it during a drag-resize.
   */
  syncSize(send: (cols: number, rows: number) => void): void;
}

/** Re-exported so callers don't need to import the addon package directly. */
export type SearchOptions = ISearchOptions;

/**
 * Create + mount an xterm.js instance into `container`. Caller owns disposing
 * the returned handle (typically in a Svelte onMount cleanup).
 */
export function createXterm(
  container: HTMLElement,
  onInput: (data: string) => void
): XtermHandle {
  const term = new Terminal(DEFAULT_OPTIONS);
  const fit = new FitAddon();
  const search = new SearchAddon();

  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new WebLinksAddon((_event, uri) => {
    // Restrict to http(s) so a hostile escape sequence can not surface
    // file:/// or custom-protocol links.
    if (uri.startsWith('http://') || uri.startsWith('https://')) {
      window.open(uri, '_blank', 'noopener,noreferrer');
    }
  }));
  term.loadAddon(new CanvasAddon());

  term.open(container);
  // First fit must happen after the container has a non-zero size. The
  // ResizeObserver below will pick up any later changes.
  queueMicrotask(() => {
    try { fit.fit(); } catch { /* container not yet sized */ }
  });

  const inputDisposable = term.onData(onInput);

  let resizeTimer: number | null = null;
  let pendingResize: ((cols: number, rows: number) => void) | null = null;
  const observer = new ResizeObserver(() => {
    try { fit.fit(); } catch { return; }
    if (!pendingResize) return;
    if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resizeTimer = null;
      pendingResize?.(term.cols, term.rows);
    }, 50);
  });
  observer.observe(container);

  return {
    term,
    fit,
    search,
    syncSize(send) {
      pendingResize = send;
      // Also send once immediately so the PTY learns about the initial size.
      send(term.cols, term.rows);
    },
    dispose() {
      observer.disconnect();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      inputDisposable.dispose();
      // SearchAddon registers as a Terminal addon so term.dispose() will also
      // dispose it. Calling dispose ourselves first would double-dispose.
      term.dispose();
    }
  };
}

<script lang="ts">
  import { onMount } from 'svelte';
  import {
    X,
    GripHorizontal,
    Maximize2,
    Minimize2,
    Search,
    ChevronUp,
    ChevronDown,
    CaseSensitive
  } from '@lucide/svelte';
  import { createXterm } from './xtermWrapper';
  import {
    subscribePty,
    writeToTerminal,
    resizeTerminal,
    killTerminal
  } from '../ipc/wails';
  import { getCanvasContext, type TerminalTileState } from '../state/canvasState.svelte';
  import { keybindings } from '../keybindings/store.svelte';
  import { toast } from '../ui/toast';

  interface Props {
    tile: TerminalTileState;
  }

  let { tile }: Props = $props();
  const canvas = getCanvasContext();

  // Maximize state. When this tile is the maximized one we override its world
  // position + size so it fills the visible canvas viewport. The parent's
  // translate+scale world transform still applies, so we work backwards from
  // screen-space (0,0) → world-space coords to make the tile land at the
  // viewport edges regardless of pan/zoom.
  const isMaximized = $derived(canvas.maximizedId === tile.id);
  const isHiddenByMaximize = $derived(canvas.maximizedId !== null && canvas.maximizedId !== tile.id);
  const maxPos = $derived.by(() => {
    if (!isMaximized) return null;
    const z = canvas.viewport.zoom || 1;
    return {
      left: -canvas.viewport.x / z,
      top: -canvas.viewport.y / z,
      width: canvas.viewWidth / z,
      height: canvas.viewHeight / z
    };
  });
  const renderLeft = $derived(maxPos?.left ?? tile.x);
  const renderTop = $derived(maxPos?.top ?? tile.y);
  const renderWidth = $derived(maxPos?.width ?? tile.width);
  const renderHeight = $derived(maxPos?.height ?? tile.height);

  // Frustum culling: a tile fully outside the visible viewport (plus a small
  // prefetch margin) skips paint via visibility:hidden + content-visibility.
  // xterm + PTY stay mounted — incoming bytes still hit the buffer and replay
  // instantly when the tile scrolls back in. Without culling, every tile
  // repaints its canvas every animation frame even when nothing on screen
  // would change.
  const CULL_MARGIN = 200;
  const visible = $derived.by(() => {
    if (isMaximized) return true;
    if (isHiddenByMaximize) return false;
    const z = canvas.viewport.zoom;
    const left = tile.x * z + canvas.viewport.x;
    const top = tile.y * z + canvas.viewport.y;
    const right = left + tile.width * z;
    const bottom = top + tile.height * z;
    const vw = canvas.viewWidth;
    const vh = canvas.viewHeight;
    if (vw === 0 || vh === 0) return true; // pre-measure: assume visible
    return (
      right >= -CULL_MARGIN &&
      bottom >= -CULL_MARGIN &&
      left <= vw + CULL_MARGIN &&
      top <= vh + CULL_MARGIN
    );
  });

  let termEl: HTMLDivElement;
  let headerEl: HTMLDivElement;

  // NEVER wrap this in $state — see xtermWrapper.ts comment.
  let handle: ReturnType<typeof createXterm> | null = null;
  let unsubscribe: (() => void) | null = null;

  onMount(() => {
    handle = createXterm(termEl, (data) => {
      const bytes = new TextEncoder().encode(data);
      void writeToTerminal(tile.id, bytes);
    });

    unsubscribe = subscribePty(
      tile.id,
      (bytes) => handle?.term.write(bytes),
      (err) => {
        if (err) handle?.term.writeln(`\r\n[exit: ${err}]`);
        else handle?.term.writeln(`\r\n[exit]`);
      }
    );

    handle.syncSize((cols, rows) => {
      void resizeTerminal(tile.id, cols, rows);
    });

    return () => {
      unsubscribe?.();
      handle?.dispose();
      handle = null;
      void killTerminal(tile.id);
    };
  });

  // ----- drag the header to move the tile in world space -----
  let dragging = $state(false);
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  // Last world position written during a drag — used to derive frame-to-frame
  // deltas when group-moving multiple tiles together.
  let dragLastWorldX = 0;
  let dragLastWorldY = 0;
  let groupDragging = false;

  function onHeaderPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    // Bail if the press started on a button (close, future menu, ...). Without
    // this we would setPointerCapture on the header, and pointer capture
    // re-targets the follow-up click event to the capture element — meaning
    // the button's onclick never fires.
    if ((e.target as HTMLElement).closest('button')) return;
    // Dragging a maximized tile makes no sense — its world coords are derived
    // from the viewport each frame, so any mutation would be clobbered.
    if (isMaximized) return;
    e.stopPropagation();
    dragging = true;
    const world = canvas.screenToWorld(e.clientX, e.clientY);
    dragOffsetX = world.x - tile.x;
    dragOffsetY = world.y - tile.y;
    dragLastWorldX = world.x;
    dragLastWorldY = world.y;
    // Group drag fires when this tile is part of an active multi-select. If
    // it's not in the set, treat the drag as single-tile + reset selection
    // unless the user is shift-clicking to extend.
    if (canvas.isSelected(tile.id) && canvas.selectedIds.size > 1) {
      groupDragging = true;
    } else if (e.shiftKey || e.ctrlKey || e.metaKey) {
      canvas.selectOne(tile.id, true);
      groupDragging = canvas.selectedIds.size > 1 && canvas.isSelected(tile.id);
    } else {
      canvas.selectOne(tile.id, false);
      groupDragging = false;
    }
    headerEl.setPointerCapture(e.pointerId);
  }

  function onHeaderDoubleClick(e: MouseEvent) {
    // Skip dbl-clicks that originated on a header button so close/maximize
    // clicks don't also trigger the toggle.
    if ((e.target as HTMLElement).closest('button')) return;
    canvas.toggleMaximize(tile.id);
  }

  function onToggleMaximize() {
    canvas.toggleMaximize(tile.id);
  }

  // ----- inline rename -----
  // Rename target lives on the store so callers outside this component (F2
  // keybind, future palette action) can trigger an edit without holding a
  // component reference.
  const renaming = $derived(canvas.renamingTileId === tile.id);
  let renameDraft = $state('');

  // Whenever this tile flips into renaming mode, prime the input with the
  // current name. Without this the draft would carry over from a previous
  // rename attempt or render empty on first edit.
  $effect(() => {
    if (renaming) renameDraft = tile.name;
  });

  function startRename() {
    canvas.beginRename(tile.id);
  }

  function commitRename() {
    const next = renameDraft.trim();
    canvas.beginRename(null);
    if (!next || next === tile.name) return;
    canvas.renameTerminal(tile.id, next);
  }

  function cancelRename() {
    canvas.beginRename(null);
  }

  function onRenameKey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRename();
    }
  }

  function onHeaderPointerMove(e: PointerEvent) {
    if (!dragging) return;
    const world = canvas.screenToWorld(e.clientX, e.clientY);
    if (groupDragging) {
      // Move every member of the selection by the same delta so the relative
      // layout is preserved. The drag pivot tile is included so it tracks
      // the cursor naturally.
      const dx = world.x - dragLastWorldX;
      const dy = world.y - dragLastWorldY;
      canvas.moveTiles(canvas.selectedIds, dx, dy);
      dragLastWorldX = world.x;
      dragLastWorldY = world.y;
    } else {
      // Mutate the tile prop directly — it is the same deep-proxied object
      // stored in canvas.terminals, so changes flow through reactivity without
      // an array lookup per move event.
      tile.x = canvas.snap(world.x - dragOffsetX);
      tile.y = canvas.snap(world.y - dragOffsetY);
    }
  }

  function onHeaderPointerUp(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    groupDragging = false;
    headerEl.releasePointerCapture(e.pointerId);
  }

  // ----- SE-corner resize -----
  // Minimums chosen so the xterm grid stays usable (~28 cols × 6 rows at the
  // default 13px font). Smaller and the prompt wraps before any output shows.
  const MIN_TILE_WIDTH = 240;
  const MIN_TILE_HEIGHT = 140;
  let resizing = $state(false);
  // $state so bind:this still tracks across the {#if !isMaximized} mount/unmount
  // — without it Svelte warns and the unbound ref can be left dangling.
  let resizeHandleEl = $state<HTMLDivElement | null>(null);
  let resizeStartX = 0;
  let resizeStartY = 0;
  let resizeStartW = 0;
  let resizeStartH = 0;

  function onResizePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.stopPropagation();
    resizing = true;
    resizeStartX = e.clientX;
    resizeStartY = e.clientY;
    resizeStartW = tile.width;
    resizeStartH = tile.height;
    resizeHandleEl?.setPointerCapture(e.pointerId);
  }

  function onResizePointerMove(e: PointerEvent) {
    if (!resizing) return;
    // Screen-space delta converted to world space — without /zoom, a partial
    // zoom-out would scale the handle's effective sensitivity, making fine
    // resizes impossible at low zoom.
    const z = canvas.viewport.zoom || 1;
    const dx = (e.clientX - resizeStartX) / z;
    const dy = (e.clientY - resizeStartY) / z;
    tile.width = Math.max(MIN_TILE_WIDTH, canvas.snap(resizeStartW + dx));
    tile.height = Math.max(MIN_TILE_HEIGHT, canvas.snap(resizeStartH + dy));
    // xtermWrapper's ResizeObserver picks up the container size change on the
    // next frame, debounces, and forwards cols/rows to the PTY — no direct
    // IPC call needed here.
  }

  function onResizePointerUp(e: PointerEvent) {
    if (!resizing) return;
    resizing = false;
    resizeHandleEl?.releasePointerCapture(e.pointerId);
  }

  // ----- in-tile search overlay -----
  let searching = $state(false);
  let searchQuery = $state('');
  let searchCase = $state(false);
  let searchEl = $state<HTMLInputElement | null>(null);

  function openSearch() {
    searching = true;
    canvas.selectedId = tile.id;
    // Focus the input on the next tick so the autofocus attribute fires after
    // the input has actually mounted.
    queueMicrotask(() => searchEl?.focus());
  }

  function closeSearch() {
    searching = false;
    handle?.search.clearDecorations();
  }

  function findNext() {
    if (!handle || !searchQuery) return;
    handle.search.findNext(searchQuery, { caseSensitive: searchCase });
  }

  function findPrev() {
    if (!handle || !searchQuery) return;
    handle.search.findPrevious(searchQuery, { caseSensitive: searchCase });
  }

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) findPrev();
      else findNext();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeSearch();
    }
  }

  async function doCopy(): Promise<boolean> {
    if (!handle) return false;
    const sel = handle.term.getSelection();
    if (!sel) return false;
    try {
      await navigator.clipboard.writeText(sel);
      return true;
    } catch (err) {
      toast.error('Copy failed', err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  async function doPaste(): Promise<boolean> {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return false;
      const bytes = new TextEncoder().encode(text);
      void writeToTerminal(tile.id, bytes);
      return true;
    } catch (err) {
      toast.error('Paste failed', err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  function isSelected(): boolean {
    return canvas.selectedId === tile.id;
  }

  // Per-tile keybind registration. Handlers decline (return false) when this
  // tile is not the selected one so the dispatcher walks down the stack to
  // the tile that should actually receive the keystroke.
  onMount(() => {
    const offCopy = keybindings.on('term.copy', () => {
      if (!isSelected()) return false;
      // Only claim the event when there's actually a selection — otherwise we
      // would swallow Ctrl+Shift+C inside an empty terminal and the user would
      // think the binding is broken.
      if (!handle?.term.hasSelection()) return false;
      void doCopy();
    });
    const offPaste = keybindings.on('term.paste', () => {
      if (!isSelected()) return false;
      void doPaste();
    });
    const offSearch = keybindings.on('term.search', () => {
      if (!isSelected()) return false;
      openSearch();
    });
    const offSearchClose = keybindings.on('term.searchClose', () => {
      // Escape is shared with tile.exitMaximize — return false unless we're
      // the selected tile AND the search overlay is actually open, so the
      // dispatcher can pass the key on to the maximize handler when relevant.
      if (!isSelected() || !searching) return false;
      closeSearch();
    });
    return () => {
      offCopy();
      offPaste();
      offSearch();
      offSearchClose();
    };
  });

  function onClose() {
    // removeTerminal triggers component unmount; the onMount cleanup callback
    // calls killTerminal, so the PTY shuts down without a separate IPC here.
    canvas.removeTerminal(tile.id);
  }

  function stopPointer(e: PointerEvent) {
    e.stopPropagation();
    canvas.bringToFront(tile.id);
    canvas.selectedId = tile.id;
  }
</script>

<div
  role="group"
  aria-label={tile.name}
  class="absolute flex flex-col overflow-hidden rounded-md border bg-[#0d1117] shadow-lg"
  class:border-slate-700={!isMaximized && !canvas.isSelected(tile.id)}
  class:border-blue-500={isMaximized}
  class:border-blue-400={!isMaximized && canvas.isSelected(tile.id)}
  class:ring-2={!isMaximized && canvas.isSelected(tile.id)}
  class:ring-blue-400={!isMaximized && canvas.isSelected(tile.id)}
  style:left="{renderLeft}px"
  style:top="{renderTop}px"
  style:width="{renderWidth}px"
  style:height="{renderHeight}px"
  style:z-index={isMaximized ? 1_000_000 : tile.zIndex}
  style:visibility={visible ? 'visible' : 'hidden'}
  style:content-visibility={visible ? 'visible' : 'hidden'}
  style:pointer-events={visible ? 'auto' : 'none'}
  style:contain-intrinsic-size="{renderWidth}px {renderHeight}px"
  onpointerdown={stopPointer}
  onwheel={(e) => e.stopPropagation()}
>
  <div
    bind:this={headerEl}
    role="toolbar"
    tabindex="-1"
    aria-label="Terminal header — drag to move, double-click to maximize"
    class="flex h-7 shrink-0 select-none items-center justify-between border-b border-slate-700/80 bg-slate-800/60 px-2 text-xs text-slate-300"
    style:cursor={isMaximized ? 'default' : dragging ? 'grabbing' : 'grab'}
    onpointerdown={onHeaderPointerDown}
    onpointermove={onHeaderPointerMove}
    onpointerup={onHeaderPointerUp}
    onpointercancel={onHeaderPointerUp}
    ondblclick={onHeaderDoubleClick}
  >
    <span class="flex min-w-0 flex-1 items-center gap-1.5 truncate">
      <GripHorizontal size={12} class="shrink-0 text-slate-500" />
      {#if renaming}
        <!-- svelte-ignore a11y_autofocus -->
        <input
          type="text"
          bind:value={renameDraft}
          class="min-w-0 flex-1 rounded border border-blue-500 bg-slate-900 px-1 text-xs text-slate-100 focus:outline-none"
          autofocus
          onclick={(e) => e.stopPropagation()}
          onpointerdown={(e) => e.stopPropagation()}
          onkeydown={onRenameKey}
          onblur={commitRename}
        />
      {:else}
        <button
          type="button"
          class="min-w-0 flex-1 truncate text-left"
          title="Double-click to rename"
          ondblclick={(e) => {
            e.stopPropagation();
            startRename();
          }}
          onpointerdown={(e) => e.stopPropagation()}
        >
          {tile.name}
        </button>
      {/if}
    </span>
    <div class="flex items-center gap-0.5">
      <button
        class="flex items-center rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-slate-100"
        title="Search (Ctrl+F)"
        onclick={openSearch}
      >
        <Search size={12} />
      </button>
      <button
        class="flex items-center rounded p-1 text-slate-400 hover:bg-slate-700 hover:text-slate-100"
        title={isMaximized ? 'Restore (Esc)' : 'Maximize (F11)'}
        onclick={onToggleMaximize}
      >
        {#if isMaximized}
          <Minimize2 size={12} />
        {:else}
          <Maximize2 size={12} />
        {/if}
      </button>
      <button
        class="flex items-center rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
        title="Close terminal"
        onclick={onClose}
      >
        <X size={12} />
      </button>
    </div>
  </div>

  <div class="relative flex-1 overflow-hidden p-1">
    <div bind:this={termEl} class="h-full w-full"></div>

    {#if searching}
      <!--
        Search overlay sits over the top-right of the terminal area. We block
        wheel/pointer propagation so panning the canvas or scrolling the
        xterm buffer underneath doesn't fire while the user is typing.
      -->
      <div
        role="search"
        class="absolute right-2 top-2 z-20 flex items-center gap-1 rounded-md border border-slate-700 bg-[#0d1117]/95 p-1 shadow-lg backdrop-blur-sm"
        onpointerdown={(e) => e.stopPropagation()}
        onwheel={(e) => e.stopPropagation()}
      >
        <Search size={11} class="ml-1 text-slate-500" />
        <input
          bind:this={searchEl}
          bind:value={searchQuery}
          type="text"
          placeholder="Find in buffer…"
          aria-label="Find in terminal buffer"
          class="w-44 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
          onkeydown={onSearchKey}
          oninput={() => findNext()}
        />
        <button
          type="button"
          title="Match case"
          aria-pressed={searchCase}
          class={[
            'rounded p-1 hover:bg-slate-800',
            searchCase ? 'text-blue-300' : 'text-slate-500'
          ].join(' ')}
          onclick={() => {
            searchCase = !searchCase;
            findNext();
          }}
        >
          <CaseSensitive size={11} />
        </button>
        <button
          type="button"
          title="Previous (Shift+Enter)"
          class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          onclick={findPrev}
        >
          <ChevronUp size={11} />
        </button>
        <button
          type="button"
          title="Next (Enter)"
          class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          onclick={findNext}
        >
          <ChevronDown size={11} />
        </button>
        <button
          type="button"
          title="Close (Esc)"
          class="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          onclick={closeSearch}
        >
          <X size={11} />
        </button>
      </div>
    {/if}
  </div>

  <!--
    SE corner grip. Positioned absolutely so it overlays the xterm canvas
    edge without participating in flex layout. The two diagonal lines are
    pure CSS borders — no SVG/icon needed at this size. Hidden while the
    tile is maximized because its size is derived from the viewport.
  -->
  {#if !isMaximized}
  <div
    bind:this={resizeHandleEl}
    role="separator"
    aria-label="Resize terminal"
    aria-orientation="vertical"
    class="absolute bottom-0 right-0 z-10 h-3.5 w-3.5 cursor-nwse-resize"
    style:cursor={resizing ? 'nwse-resize' : 'nwse-resize'}
    onpointerdown={onResizePointerDown}
    onpointermove={onResizePointerMove}
    onpointerup={onResizePointerUp}
    onpointercancel={onResizePointerUp}
  >
    <div
      class="absolute bottom-[3px] right-[3px] h-2 w-2"
      style:background-image="linear-gradient(135deg, transparent 0 40%, rgb(100 116 139 / 0.7) 40% 55%, transparent 55% 70%, rgb(100 116 139 / 0.7) 70% 85%, transparent 85%)"
    ></div>
  </div>
  {/if}
</div>

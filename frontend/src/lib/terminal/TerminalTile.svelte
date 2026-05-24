<script lang="ts">
  import { onMount } from 'svelte';
  import { X, GripHorizontal } from '@lucide/svelte';
  import { createXterm } from './xtermWrapper';
  import {
    subscribePty,
    writeToTerminal,
    resizeTerminal,
    killTerminal
  } from '../ipc/wails';
  import { getCanvasContext, type TerminalTileState } from '../state/canvasState.svelte';

  interface Props {
    tile: TerminalTileState;
  }

  let { tile }: Props = $props();
  const canvas = getCanvasContext();

  // Frustum culling: a tile fully outside the visible viewport (plus a small
  // prefetch margin) skips paint via visibility:hidden + content-visibility.
  // xterm + PTY stay mounted — incoming bytes still hit the buffer and replay
  // instantly when the tile scrolls back in. Without culling, every tile
  // repaints its canvas every animation frame even when nothing on screen
  // would change.
  const CULL_MARGIN = 200;
  const visible = $derived.by(() => {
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

  function onHeaderPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    // Bail if the press started on a button (close, future menu, ...). Without
    // this we would setPointerCapture on the header, and pointer capture
    // re-targets the follow-up click event to the capture element — meaning
    // the button's onclick never fires.
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    dragging = true;
    const world = canvas.screenToWorld(e.clientX, e.clientY);
    dragOffsetX = world.x - tile.x;
    dragOffsetY = world.y - tile.y;
    headerEl.setPointerCapture(e.pointerId);
  }

  function onHeaderPointerMove(e: PointerEvent) {
    if (!dragging) return;
    // Mutate the tile prop directly — it is the same deep-proxied object
    // stored in canvas.terminals, so changes flow through reactivity without
    // an array lookup per move event.
    const world = canvas.screenToWorld(e.clientX, e.clientY);
    tile.x = world.x - dragOffsetX;
    tile.y = world.y - dragOffsetY;
  }

  function onHeaderPointerUp(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    headerEl.releasePointerCapture(e.pointerId);
  }

  // ----- SE-corner resize -----
  // Minimums chosen so the xterm grid stays usable (~28 cols × 6 rows at the
  // default 13px font). Smaller and the prompt wraps before any output shows.
  const MIN_TILE_WIDTH = 240;
  const MIN_TILE_HEIGHT = 140;
  let resizing = $state(false);
  let resizeHandleEl: HTMLDivElement;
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
    resizeHandleEl.setPointerCapture(e.pointerId);
  }

  function onResizePointerMove(e: PointerEvent) {
    if (!resizing) return;
    // Screen-space delta converted to world space — without /zoom, a partial
    // zoom-out would scale the handle's effective sensitivity, making fine
    // resizes impossible at low zoom.
    const z = canvas.viewport.zoom || 1;
    const dx = (e.clientX - resizeStartX) / z;
    const dy = (e.clientY - resizeStartY) / z;
    tile.width = Math.max(MIN_TILE_WIDTH, resizeStartW + dx);
    tile.height = Math.max(MIN_TILE_HEIGHT, resizeStartH + dy);
    // xtermWrapper's ResizeObserver picks up the container size change on the
    // next frame, debounces, and forwards cols/rows to the PTY — no direct
    // IPC call needed here.
  }

  function onResizePointerUp(e: PointerEvent) {
    if (!resizing) return;
    resizing = false;
    resizeHandleEl.releasePointerCapture(e.pointerId);
  }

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
  class="absolute flex flex-col overflow-hidden rounded-md border border-slate-700/80 bg-[#0d1117] shadow-lg"
  style:left="{tile.x}px"
  style:top="{tile.y}px"
  style:width="{tile.width}px"
  style:height="{tile.height}px"
  style:z-index={tile.zIndex}
  style:visibility={visible ? 'visible' : 'hidden'}
  style:content-visibility={visible ? 'visible' : 'hidden'}
  style:pointer-events={visible ? 'auto' : 'none'}
  style:contain-intrinsic-size="{tile.width}px {tile.height}px"
  onpointerdown={stopPointer}
  onwheel={(e) => e.stopPropagation()}
>
  <div
    bind:this={headerEl}
    role="toolbar"
    tabindex="-1"
    aria-label="Terminal header — drag to move"
    class="flex h-7 shrink-0 select-none items-center justify-between border-b border-slate-700/80 bg-slate-800/60 px-2 text-xs text-slate-300"
    style:cursor={dragging ? 'grabbing' : 'grab'}
    onpointerdown={onHeaderPointerDown}
    onpointermove={onHeaderPointerMove}
    onpointerup={onHeaderPointerUp}
    onpointercancel={onHeaderPointerUp}
  >
    <span class="flex items-center gap-1.5 truncate">
      <GripHorizontal size={12} class="shrink-0 text-slate-500" />
      <span class="truncate">{tile.name}</span>
    </span>
    <button
      class="flex items-center rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
      title="Close terminal"
      onclick={onClose}
    >
      <X size={12} />
    </button>
  </div>

  <div class="relative flex-1 overflow-hidden p-1">
    <div bind:this={termEl} class="h-full w-full"></div>
  </div>

  <!--
    SE corner grip. Positioned absolutely so it overlays the xterm canvas
    edge without participating in flex layout. The two diagonal lines are
    pure CSS borders — no SVG/icon needed at this size.
  -->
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
</div>

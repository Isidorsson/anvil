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
  import { canvas, type TerminalTileState } from '../state/canvasState.svelte';
  import { canvasOps } from '../canvas/canvasOps.svelte';

  interface Props {
    tile: TerminalTileState;
  }

  let { tile }: Props = $props();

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
    const vw = canvasOps.viewWidth;
    const vh = canvasOps.viewHeight;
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
</div>

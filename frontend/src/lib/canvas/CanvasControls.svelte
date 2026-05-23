<script lang="ts">
  import {
    ZoomIn,
    ZoomOut,
    Maximize2,
    Locate,
    LayoutGrid,
    Rows3,
    Columns3,
    LayoutTemplate,
    Layers,
    ChevronUp
  } from '@lucide/svelte';
  import { canvas } from '../state/canvasState.svelte';
  import { canvasOps } from './canvasOps.svelte';
  import { computeLayout, LAYOUT_OPTIONS, type LayoutId } from './layouts';
  import Tooltip from '../ui/Tooltip.svelte';

  // Multiplicative zoom step — matches the wheel step in Canvas.svelte for
  // consistency between button and trackpad zoom.
  const STEP = 0.2;

  const zoomPct = $derived(Math.round(canvas.viewport.zoom * 100));
  const hasTiles = $derived(canvas.list.length > 0);

  let arrangeOpen = $state(false);
  let arrangeEl: HTMLDivElement | null = $state(null);

  // Click-outside close. Mirrors the sidebar shell-picker pattern.
  $effect(() => {
    if (!arrangeOpen) return;
    function onDocPointer(e: PointerEvent) {
      if (!arrangeEl) return;
      if (arrangeEl.contains(e.target as Node)) return;
      arrangeOpen = false;
    }
    document.addEventListener('pointerdown', onDocPointer, true);
    return () => document.removeEventListener('pointerdown', onDocPointer, true);
  });

  const LAYOUT_ICONS: Record<LayoutId, typeof LayoutGrid> = {
    grid: LayoutGrid,
    rows: Rows3,
    columns: Columns3,
    masonry: LayoutTemplate,
    cascade: Layers
  };

  function zoomIn() {
    canvas.zoomBy(canvas.viewport.zoom * STEP, canvasOps.viewWidth, canvasOps.viewHeight);
  }

  function zoomOut() {
    canvas.zoomBy(-canvas.viewport.zoom * STEP, canvasOps.viewWidth, canvasOps.viewHeight);
  }

  function resetZoom() {
    canvas.setZoom(1, canvasOps.viewWidth, canvasOps.viewHeight);
  }

  function fitAll() {
    canvas.fitAll(canvasOps.viewWidth, canvasOps.viewHeight);
  }

  /** Compute the chosen layout against a fresh tile snapshot, write the new
   * positions in one batch, then frame everything inside the viewport so the
   * user immediately sees the result. */
  function applyArrangement(id: LayoutId) {
    arrangeOpen = false;
    if (canvas.list.length === 0) return;
    const positions = computeLayout(id, canvas.list);
    canvas.applyLayout(positions);
    // Defer so the tile components have a tick to react to size changes
    // (xterm fit-addon repaints on next frame) before we compute bounds.
    requestAnimationFrame(() =>
      canvas.fitAll(canvasOps.viewWidth, canvasOps.viewHeight)
    );
  }
</script>

<div
  class="pointer-events-auto absolute bottom-3 left-3 z-50 flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-[#0d1117]/90 p-1 text-slate-200 shadow-lg backdrop-blur-sm"
>
  <Tooltip label="Zoom out" side="top">
    {#snippet trigger(props)}
      <button
        {...props}
        class="rounded p-1.5 hover:bg-slate-700/60 disabled:opacity-40"
        onclick={zoomOut}
        aria-label="Zoom out"
      >
        <ZoomOut size={14} />
      </button>
    {/snippet}
  </Tooltip>

  <Tooltip label="Reset to 100%" side="top">
    {#snippet trigger(props)}
      <button
        {...props}
        class="min-w-[44px] rounded px-1.5 py-1 text-center text-[11px] tabular-nums hover:bg-slate-700/60"
        onclick={resetZoom}
        aria-label="Reset zoom"
      >
        {zoomPct}%
      </button>
    {/snippet}
  </Tooltip>

  <Tooltip label="Zoom in" side="top">
    {#snippet trigger(props)}
      <button
        {...props}
        class="rounded p-1.5 hover:bg-slate-700/60 disabled:opacity-40"
        onclick={zoomIn}
        aria-label="Zoom in"
      >
        <ZoomIn size={14} />
      </button>
    {/snippet}
  </Tooltip>

  <div class="mx-1 h-5 w-px bg-slate-700/80"></div>

  <Tooltip label="Fit all terminals" side="top">
    {#snippet trigger(props)}
      <button
        {...props}
        class="rounded p-1.5 hover:bg-slate-700/60 disabled:opacity-40"
        onclick={fitAll}
        disabled={canvas.list.length === 0}
        aria-label="Fit all"
      >
        <Maximize2 size={14} />
      </button>
    {/snippet}
  </Tooltip>

  <Tooltip label="Recenter on origin" side="top">
    {#snippet trigger(props)}
      <button
        {...props}
        class="rounded p-1.5 hover:bg-slate-700/60"
        onclick={() => canvas.resetView()}
        aria-label="Recenter"
      >
        <Locate size={14} />
      </button>
    {/snippet}
  </Tooltip>

  <div class="mx-1 h-5 w-px bg-slate-700/80"></div>

  <div bind:this={arrangeEl} class="relative flex items-center">
    <Tooltip label="Arrange terminals" side="top">
      {#snippet trigger(props)}
        <button
          {...props}
          class="flex items-center gap-0.5 rounded p-1.5 hover:bg-slate-700/60 disabled:opacity-40"
          disabled={!hasTiles}
          onclick={() => (arrangeOpen = !arrangeOpen)}
          aria-haspopup="menu"
          aria-expanded={arrangeOpen}
          aria-label="Arrange terminals"
        >
          <LayoutGrid size={14} />
          <ChevronUp size={11} class="opacity-60" />
        </button>
      {/snippet}
    </Tooltip>

    {#if arrangeOpen}
      <div
        role="menu"
        class="absolute bottom-full left-0 z-50 mb-1 w-56 overflow-hidden rounded-md border border-slate-700 bg-[#0d1117] py-1 text-xs shadow-xl"
      >
        <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-slate-500">
          Arrange
        </div>
        {#each LAYOUT_OPTIONS as opt (opt.id)}
          {@const Icon = LAYOUT_ICONS[opt.id]}
          <button
            type="button"
            role="menuitem"
            class="flex w-full items-start gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800"
            onclick={() => applyArrangement(opt.id)}
          >
            <Icon size={13} class="mt-0.5 shrink-0 text-slate-400" />
            <div class="min-w-0 flex-1">
              <div class="text-slate-100">{opt.label}</div>
              <div class="truncate text-[10px] text-slate-500">{opt.description}</div>
            </div>
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>

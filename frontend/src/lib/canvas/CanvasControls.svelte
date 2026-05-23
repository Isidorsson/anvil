<script lang="ts">
  import { ZoomIn, ZoomOut, Maximize2, Locate } from '@lucide/svelte';
  import { canvas } from '../state/canvasState.svelte';
  import { canvasOps } from './canvasOps.svelte';
  import Tooltip from '../ui/Tooltip.svelte';

  // Multiplicative zoom step — matches the wheel step in Canvas.svelte for
  // consistency between button and trackpad zoom.
  const STEP = 0.2;

  const zoomPct = $derived(Math.round(canvas.viewport.zoom * 100));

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
</div>

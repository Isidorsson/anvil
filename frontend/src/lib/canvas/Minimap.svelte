<script lang="ts">
  import { canvas } from '../state/canvasState.svelte';
  import { canvasOps } from './canvasOps.svelte';

  interface Props {
    /** Outer minimap size in CSS pixels. */
    width?: number;
    height?: number;
    /** World-space padding around tile bounds when fitting. */
    padding?: number;
  }

  let { width = 200, height = 140, padding = 200 }: Props = $props();

  let svgEl: SVGSVGElement;
  let dragging = $state(false);

  // Derived bounds: union of every tile's AABB + a fixed pad so the minimap
  // doesn't redraw frantically when a tile sits near the edge during a drag.
  // When the canvas is empty we synthesize a bounds around the world origin
  // so the viewport rect (which can be anywhere) still has somewhere to live.
  const bounds = $derived.by(() => {
    const b = canvas.worldBounds();
    if (b) {
      return {
        x: b.x - padding,
        y: b.y - padding,
        width: b.width + padding * 2,
        height: b.height + padding * 2
      };
    }
    return { x: -width, y: -height, width: width * 2, height: height * 2 };
  });

  // Uniform scale that fits world bounds into the minimap box, preserving
  // aspect — letterboxed inside the SVG.
  const scale = $derived(Math.min(width / bounds.width, height / bounds.height));
  const offsetX = $derived((width - bounds.width * scale) / 2);
  const offsetY = $derived((height - bounds.height * scale) / 2);

  function worldToMini(wx: number, wy: number) {
    return {
      x: (wx - bounds.x) * scale + offsetX,
      y: (wy - bounds.y) * scale + offsetY
    };
  }

  function miniToWorld(mx: number, my: number) {
    return {
      x: (mx - offsetX) / scale + bounds.x,
      y: (my - offsetY) / scale + bounds.y
    };
  }

  // Screen viewport rectangle expressed in world space, then mapped to mini.
  // Screen origin in world: -viewport / zoom. Screen size in world: view / zoom.
  const viewRect = $derived.by(() => {
    const z = canvas.viewport.zoom;
    const wx = -canvas.viewport.x / z;
    const wy = -canvas.viewport.y / z;
    const ww = canvasOps.viewWidth / z;
    const wh = canvasOps.viewHeight / z;
    const tl = worldToMini(wx, wy);
    return { x: tl.x, y: tl.y, width: ww * scale, height: wh * scale };
  });

  function jumpToEvent(e: PointerEvent) {
    const rect = svgEl.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const world = miniToWorld(mx, my);
    canvas.centerOnPoint(world.x, world.y, canvasOps.viewWidth, canvasOps.viewHeight);
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragging = true;
    svgEl.setPointerCapture(e.pointerId);
    jumpToEvent(e);
  }

  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    jumpToEvent(e);
  }

  function onPointerUp(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    svgEl.releasePointerCapture(e.pointerId);
  }
</script>

<div
  class="pointer-events-auto absolute bottom-3 right-3 z-50 overflow-hidden rounded-md border border-slate-700/80 bg-[#0d1117]/90 shadow-lg backdrop-blur-sm"
  style:width="{width}px"
  style:height="{height}px"
>
  <svg
    bind:this={svgEl}
    role="application"
    aria-label="Canvas minimap — click to pan"
    {width}
    {height}
    class="block cursor-crosshair"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerUp}
    onwheel={(e) => e.stopPropagation()}
    oncontextmenu={(e) => e.preventDefault()}
  >
    <!-- Tile previews -->
    {#each canvas.list as tile (tile.id)}
      {@const tl = worldToMini(tile.x, tile.y)}
      <rect
        x={tl.x}
        y={tl.y}
        width={Math.max(2, tile.width * scale)}
        height={Math.max(2, tile.height * scale)}
        rx={1.5}
        class={tile.id === canvas.selectedId
          ? 'fill-sky-500/60 stroke-sky-300'
          : 'fill-slate-500/40 stroke-slate-400/70'}
        stroke-width="1"
      />
    {/each}

    <!-- Viewport rectangle -->
    <rect
      x={viewRect.x}
      y={viewRect.y}
      width={viewRect.width}
      height={viewRect.height}
      class="fill-sky-400/10 stroke-sky-300"
      stroke-width="1.5"
      pointer-events="none"
    />
  </svg>
</div>

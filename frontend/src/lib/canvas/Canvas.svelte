<script lang="ts">
  import { getCanvasContext } from '../state/canvasState.svelte';
  import type { Snippet } from 'svelte';

  const canvas = getCanvasContext();

  interface Props {
    /** Rendered inside the world-space transformed layer. Place terminal tiles here. */
    children?: Snippet;
    /** Fires on right-click with world-space coords; use for "spawn here". */
    onContextSpawn?: (worldX: number, worldY: number) => void;
  }

  let { children, onContextSpawn }: Props = $props();

  // Spacebar + drag pans, but plain left-drag also pans when not over a tile.
  // We track mouse state on the outer div; tiles call stopPropagation on
  // their own pointer events so dragging a tile does not pan the canvas.
  let panning = $state(false);
  let lastX = 0;
  let lastY = 0;

  function onPointerDown(e: PointerEvent) {
    // middle-click or left-click on empty canvas pans
    if (e.button !== 0 && e.button !== 1) return;
    panning = true;
    lastX = e.clientX;
    lastY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent) {
    if (!panning) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.panBy(dx, dy);
  }

  function onPointerUp(e: PointerEvent) {
    if (!panning) return;
    panning = false;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    // Wheel = zoom (anchored at cursor). Shift+wheel = pan, for trackpad users
    // and anyone who wants to scroll the world without changing scale.
    // Multiplicative step so zoom feels even across the range — a flat 0.1
    // is huge at zoom 0.1 and tiny at zoom 3.
    if (e.shiftKey) {
      canvas.panBy(-e.deltaX, -e.deltaY);
      return;
    }
    const z = canvas.viewport.zoom;
    const factor = e.deltaY > 0 ? -z * 0.15 : z * 0.15;
    canvas.zoomAt(e.clientX, e.clientY, factor);
  }

  function onContextMenu(e: MouseEvent) {
    e.preventDefault();
    if (!onContextSpawn) return;
    const world = canvas.screenToWorld(e.clientX, e.clientY);
    onContextSpawn(world.x, world.y);
  }
</script>

<div
  role="application"
  aria-label="Infinite terminal canvas"
  class="relative h-full w-full overflow-hidden bg-[#0b0f17]"
  class:cursor-grabbing={panning}
  class:cursor-grab={!panning}
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
  onwheel={onWheel}
  oncontextmenu={onContextMenu}
>
  <div
    class="absolute left-0 top-0 origin-top-left will-change-transform"
    style:transform="translate({canvas.viewport.x}px, {canvas.viewport.y}px) scale({canvas.viewport.zoom})"
  >
    {@render children?.()}
  </div>

  <!-- world-origin marker so the empty canvas is not visually featureless -->
  <div
    class="pointer-events-none absolute h-px w-px bg-slate-700"
    style:left="{canvas.viewport.x}px"
    style:top="{canvas.viewport.y}px"
  ></div>
</div>

<script lang="ts">
  import { onMount } from 'svelte';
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

  // Two left-button modes on empty canvas:
  //   - plain left-drag → rubber-band selection
  //   - space+left or middle-button → pan
  // Tiles stopPropagation on their own pointer events so neither triggers
  // when the press lands on a tile body.
  let panning = $state(false);
  let lastX = 0;
  let lastY = 0;
  let spaceHeld = $state(false);

  // Rubber-band rect tracked in SCREEN space — easier to render. We project
  // into world space on release to test tile intersection.
  let banding = $state(false);
  let bandStartX = 0;
  let bandStartY = 0;
  let bandX = $state(0);
  let bandY = $state(0);
  let bandW = $state(0);
  let bandH = $state(0);
  let bandAdditive = false;

  // Spacebar tracking. Capture-phase listener so an input/text field can't
  // swallow the keystroke and leave us perpetually in "pan mode". Reset on
  // blur because keyup may not fire when focus moves to another window mid-hold.
  onMount(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeld = true;
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeld = false;
    };
    const onBlur = () => (spaceHeld = false);
    window.addEventListener('keydown', onDown, { capture: true });
    window.addEventListener('keyup', onUp, { capture: true });
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown, { capture: true });
      window.removeEventListener('keyup', onUp, { capture: true });
      window.removeEventListener('blur', onBlur);
    };
  });

  function onPointerDown(e: PointerEvent) {
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      panning = true;
      lastX = e.clientX;
      lastY = e.clientY;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button === 0) {
      // Rubber-band. Coords are relative to the canvas wrapper, computed
      // each move via the wrapper rect.
      banding = true;
      bandAdditive = e.shiftKey || e.metaKey || e.ctrlKey;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      bandStartX = e.clientX - rect.left;
      bandStartY = e.clientY - rect.top;
      bandX = bandStartX;
      bandY = bandStartY;
      bandW = 0;
      bandH = 0;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (panning) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.panBy(dx, dy);
      return;
    }
    if (banding) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      bandX = Math.min(bandStartX, x);
      bandY = Math.min(bandStartY, y);
      bandW = Math.abs(x - bandStartX);
      bandH = Math.abs(y - bandStartY);
    }
  }

  function onPointerUp(e: PointerEvent) {
    if (panning) {
      panning = false;
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      return;
    }
    if (banding) {
      banding = false;
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      // Tiny rect (a stray click) → clear selection rather than try to
      // multi-select. 4px threshold matches typical click slop.
      if (bandW < 4 && bandH < 4) {
        if (!bandAdditive) canvas.clearSelection();
        return;
      }
      // Project the screen-space band into world space using current viewport.
      const z = canvas.viewport.zoom || 1;
      const wx1 = (bandX - canvas.viewport.x) / z;
      const wy1 = (bandY - canvas.viewport.y) / z;
      const wx2 = (bandX + bandW - canvas.viewport.x) / z;
      const wy2 = (bandY + bandH - canvas.viewport.y) / z;
      const hits: string[] = [];
      for (const tile of canvas.list) {
        const tx2 = tile.x + tile.width;
        const ty2 = tile.y + tile.height;
        // AABB intersection — any overlap counts as "inside the rubber band".
        if (tile.x < wx2 && tx2 > wx1 && tile.y < wy2 && ty2 > wy1) {
          hits.push(tile.id);
        }
      }
      canvas.selectMany(hits, bandAdditive);
    }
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
  class:cursor-grab={!panning && spaceHeld}
  class:cursor-crosshair={!panning && !spaceHeld && banding}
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

  {#if banding}
    <!--
      Rubber-band rectangle. Rendered in screen space (not inside the world
      transform) so its border stays a constant 1px regardless of zoom.
    -->
    <div
      class="pointer-events-none absolute border border-blue-400/80 bg-blue-400/10"
      style:left="{bandX}px"
      style:top="{bandY}px"
      style:width="{bandW}px"
      style:height="{bandH}px"
    ></div>
  {/if}
</div>

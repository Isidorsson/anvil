<script lang="ts">
  import Canvas from './Canvas.svelte';
  import CanvasControls from './CanvasControls.svelte';
  import Minimap from './Minimap.svelte';
  import Sidebar from '../sidebar/Sidebar.svelte';
  import TerminalTile from '../terminal/TerminalTile.svelte';
  import { canvas } from '../state/canvasState.svelte';
  import { canvasOps } from './canvasOps.svelte';

  let canvasWrapper: HTMLDivElement;

  // Prime the shell list so the first user-initiated spawn isn't blocked on
  // detection. Fire-and-forget; the spawn path retries if this lost the race.
  $effect(() => {
    void canvasOps.loadShells();
  });

  $effect(() => {
    if (!canvasWrapper) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      canvasOps.viewWidth = r.width;
      canvasOps.viewHeight = r.height;
    });
    ro.observe(canvasWrapper);
    return () => ro.disconnect();
  });

  function onFocus(id: string) {
    canvas.centerOn(id, canvasOps.viewWidth, canvasOps.viewHeight);
    canvas.bringToFront(id);
  }

  function onSpawn(shellId?: string) {
    void canvasOps.spawnAtCenter({ shellId });
  }

  function onContextSpawn(worldX: number, worldY: number) {
    void canvasOps.spawnAt(worldX, worldY);
  }
</script>

<div class="flex h-full w-full">
  <Sidebar {onFocus} {onSpawn} />

  <div bind:this={canvasWrapper} class="relative flex-1">
    <Canvas onContextSpawn={onContextSpawn}>
      {#each canvas.list as tile (tile.id)}
        <TerminalTile {tile} />
      {/each}
    </Canvas>
    <CanvasControls />
    <Minimap />
  </div>
</div>

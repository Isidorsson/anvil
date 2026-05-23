<script lang="ts">
  import Canvas from './Canvas.svelte';
  import CanvasControls from './CanvasControls.svelte';
  import Minimap from './Minimap.svelte';
  import Sidebar from '../sidebar/Sidebar.svelte';
  import TerminalTile from '../terminal/TerminalTile.svelte';
  import { getCanvasStore, setCanvasContext } from '../state/canvasState.svelte';
  import { loadShells, spawnAt, spawnAtCenter } from './canvasOps.svelte';

  interface Props {
    canvasId: string;
  }

  let { canvasId }: Props = $props();

  // Resolve the store and publish context synchronously during init — Svelte 5
  // requires setContext to run before children initialise, so this MUST stay
  // at script top-level and not move inside $effect (effects fire after child
  // mount, leaving getCanvasContext to throw in TerminalTile/Sidebar/etc).
  // canvasId never mutates within a single CanvasTab instance: App.svelte
  // keys the {#each} by tab.id, so a tab-id change replaces the component.
  // svelte-ignore state_referenced_locally
  const store = getCanvasStore(canvasId);
  setCanvasContext(store);

  let canvasWrapper: HTMLDivElement;

  // Prime the shell list so the first user-initiated spawn isn't blocked on
  // detection. Fire-and-forget; the spawn path retries if this lost the race.
  $effect(() => {
    void loadShells();
  });

  $effect(() => {
    if (!canvasWrapper) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      store.viewWidth = r.width;
      store.viewHeight = r.height;
    });
    ro.observe(canvasWrapper);
    return () => ro.disconnect();
  });

  function onFocus(id: string) {
    store.centerOn(id);
    store.bringToFront(id);
  }

  function onSpawn(shellId?: string) {
    void spawnAtCenter(canvasId, { shellId });
  }

  function onContextSpawn(worldX: number, worldY: number) {
    void spawnAt(canvasId, worldX, worldY);
  }
</script>

<div class="flex h-full w-full">
  <Sidebar {onFocus} {onSpawn} />

  <div bind:this={canvasWrapper} class="relative flex-1">
    <Canvas onContextSpawn={onContextSpawn}>
      {#each store.list as tile (tile.id)}
        <TerminalTile {tile} />
      {/each}
    </Canvas>
    <CanvasControls />
    <Minimap />
  </div>
</div>

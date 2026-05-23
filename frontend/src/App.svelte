<script lang="ts">
  import { onMount } from 'svelte';
  import TabBar from './lib/tabs/TabBar.svelte';
  import CanvasTab from './lib/canvas/CanvasTab.svelte';
  import ProjectsView from './lib/projects/ProjectsView.svelte';
  import SettingsView from './lib/settings/SettingsView.svelte';
  import { tabs } from './lib/state/tabsState.svelte';
  import { projectsStore } from './lib/state/projectsState.svelte';

  // Eager-load so the Projects tab opens populated and so canvas-tab spawn
  // calls don't race the first listShells() call.
  onMount(() => {
    if (!projectsStore.loaded) void projectsStore.load();
  });
</script>

<div class="flex h-full w-full flex-col">
  <TabBar />

  <div class="relative flex-1 overflow-hidden">
    {#each tabs.tabs as tab (tab.id)}
      <!--
        Every open tab pane stays mounted; we toggle visibility via
        style:display so terminals (xterm canvases, PTY listeners) survive
        switching tabs. Unmounting CanvasTab would call killTerminal on every
        tile — see TerminalTile.svelte:49.
      -->
      <div
        class="absolute inset-0"
        style:display={tabs.activeId === tab.id ? 'block' : 'none'}
      >
        {#if tab.kind === 'projects'}
          <ProjectsView />
        {:else if tab.kind === 'canvas'}
          <CanvasTab />
        {:else if tab.kind === 'settings'}
          <SettingsView />
        {/if}
      </div>
    {/each}

    {#if tabs.tabs.length === 0}
      <div class="flex h-full w-full items-center justify-center text-xs text-slate-500">
        No tabs open. Use the + in the bar above.
      </div>
    {/if}
  </div>
</div>

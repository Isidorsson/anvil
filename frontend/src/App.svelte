<script lang="ts">
  import { onMount } from 'svelte';
  import { FolderPlus } from '@lucide/svelte';
  import { Toaster } from 'svelte-sonner';
  import { Tooltip } from 'bits-ui';
  import TabBar from './lib/tabs/TabBar.svelte';
  import CanvasTab from './lib/canvas/CanvasTab.svelte';
  import ProjectsView from './lib/projects/ProjectsView.svelte';
  import SettingsView from './lib/settings/SettingsView.svelte';
  import { tabs } from './lib/state/tabsState.svelte';
  import { projectsStore } from './lib/state/projectsState.svelte';
  import { subscribeFileDrop } from './lib/ipc/wails';
  import { toast } from './lib/ui/toast';
  import { keybindings } from './lib/keybindings/store.svelte';
  import { palette } from './lib/palette/paletteState.svelte';
  import CommandPalette from './lib/palette/CommandPalette.svelte';

  let dragging = $state(false);
  // dragenter/leave fire on every child element transition, so track depth.
  // dragging = depth > 0. Without this the overlay flickers as the cursor
  // crosses element boundaries.
  let dragDepth = 0;

  onMount(() => {
    // Load settings first, then mirror keybindings into the dispatcher cache.
    // Existing call sites that fire before this completes (other onMounts) will
    // see defaults until the await settles — same behaviour as before for any
    // setting that lives in projectsStore.settings.
    if (!projectsStore.loaded) {
      void projectsStore.load().then(() => keybindings.syncFromSettings());
    } else {
      keybindings.syncFromSettings();
    }

    // Tab nav handlers. All flow through the dispatcher so they appear in
    // Settings and can be rebound. The dispatcher already preventDefaults on
    // a hit, so the webview won't also act on Ctrl+T / Ctrl+W.
    const offReopen = keybindings.on('tab.reopen', () => {
      const opened = tabs.reopenLastClosed();
      if (!opened) toast.info('No recently closed tabs');
    });
    const offNew = keybindings.on('tab.new', () => {
      tabs.openNewCanvas();
    });
    const offClose = keybindings.on('tab.close', () => {
      if (tabs.activeId) tabs.close(tabs.activeId);
    });
    const offNext = keybindings.on('tab.next', () => focusTabByOffset(1));
    const offPrev = keybindings.on('tab.prev', () => focusTabByOffset(-1));
    // Ctrl+1..9 → jump to tab N. Built dynamically so adding/removing jump
    // actions in the registry just works.
    const offJumps: Array<() => void> = [];
    for (let i = 1; i <= 9; i++) {
      offJumps.push(
        keybindings.on(`tab.jump${i}`, () => {
          const target = tabs.tabs[i - 1];
          if (target) tabs.focus(target.id);
        })
      );
    }

    // Command palette. The "commands" mode pre-filters to action-oriented
    // entries so Ctrl+Shift+P feels more like VS Code's command palette;
    // Ctrl+P stays the broad jumper.
    const offPaletteAll = keybindings.on('palette.open', () => palette.open('all'));
    const offPaletteCmds = keybindings.on('palette.openCommands', () => palette.open('commands'));

    const unsub = subscribeFileDrop(async (_x, _y, paths) => {
      dragDepth = 0;
      dragging = false;
      if (!paths || paths.length === 0) return;
      tabs.openKind('projects');
      const result = await projectsStore.addMany(paths);
      if (result.added > 0) {
        const suffix = result.skipped > 0 ? ` (skipped ${result.skipped})` : '';
        toast.success(
          `Added ${result.added} project${result.added === 1 ? '' : 's'}${suffix}`
        );
      } else if (result.skipped > 0 && result.firstError) {
        toast.error('Could not add project', result.firstError);
      }
    });

    const onEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragDepth++;
      dragging = true;
    };
    const onLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dragging = false;
    };
    const onDrop = () => {
      dragDepth = 0;
      dragging = false;
    };

    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      offReopen();
      offNew();
      offClose();
      offNext();
      offPrev();
      for (const off of offJumps) off();
      offPaletteAll();
      offPaletteCmds();
      unsub();
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  });

  /** Move focus by ±1 through the tab strip, wrapping at the ends. No-op if
   * the bar is empty (the activeId is '' in that state). */
  function focusTabByOffset(delta: number) {
    if (tabs.tabs.length === 0) return;
    const idx = tabs.tabs.findIndex((t) => t.id === tabs.activeId);
    if (idx < 0) {
      tabs.focus(tabs.tabs[0].id);
      return;
    }
    const len = tabs.tabs.length;
    const next = (idx + delta + len) % len;
    tabs.focus(tabs.tabs[next].id);
  }
</script>

<!--
  Tooltip.Provider wraps the app so every Tooltip in the tree shares the same
  delay/skip-delay timing (matches IDE behavior — first tooltip waits, the
  next siblings flash open immediately).
-->
<Tooltip.Provider delayDuration={250} skipDelayDuration={150}>

<!--
  The `--wails-drop-target: drop` style makes the whole window a valid drop
  target for Wails's native file-drop bridge (which is what produces the
  absolute OS paths the browser DataTransfer API hides).
-->
<div class="relative flex h-full w-full flex-col" style:--wails-drop-target="drop">
  <TabBar />

  <div class="relative flex-1 overflow-hidden">
    {#each tabs.tabs as tab (tab.id)}
      <!--
        Open panes stay mounted; hidden via display:none so terminals (xterm
        canvases, PTY listeners) survive tab switches. Unmounting CanvasTab
        would call killTerminal on every tile — see TerminalTile.svelte:49.
      -->
      <div
        class="absolute inset-0"
        style:display={tabs.activeId === tab.id ? 'block' : 'none'}
      >
        {#if tab.kind === 'projects'}
          <ProjectsView />
        {:else if tab.kind === 'canvas'}
          <CanvasTab canvasId={tab.id} />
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

  {#if dragging}
    <!--
      Drop overlay. pointer-events-none so it never blocks Wails's native drop
      bridge; Wails listens on window directly and resolves OS paths even
      while this is showing.
    -->
    <div
      class="pointer-events-none absolute inset-0 z-[200] flex items-center justify-center bg-blue-500/10 backdrop-blur-[1px]"
    >
      <div
        class="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-blue-400/80 bg-[#0d1117]/90 px-10 py-8 shadow-2xl"
      >
        <FolderPlus size={32} class="text-blue-400" />
        <div class="text-sm font-medium text-slate-100">Drop folder to add as project</div>
        <div class="text-xs text-slate-400">Multiple folders supported.</div>
      </div>
    </div>
  {/if}
</div>

<CommandPalette />

<Toaster
  theme="dark"
  position="bottom-right"
  richColors
  closeButton
  toastOptions={{
    classes: {
      toast: 'border border-slate-700 bg-[#0d1117] text-slate-100'
    }
  }}
/>

</Tooltip.Provider>

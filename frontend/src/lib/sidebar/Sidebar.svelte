<script lang="ts">
  import { getCanvasContext } from '../state/canvasState.svelte';
  import { loadShells } from '../canvas/canvasOps.svelte';
  import { projectsStore } from '../state/projectsState.svelte';

  const canvas = getCanvasContext();
  import { Plus, TerminalSquare, Anvil, X, Trash2, ChevronDown, Check, Pin } from '@lucide/svelte';
  import Tooltip from '../ui/Tooltip.svelte';
  import type { ShellInfo } from '../ipc/wails';

  interface Props {
    onFocus: (id: string) => void;
    onSpawn: (shellId?: string) => void;
  }

  let { onFocus, onSpawn }: Props = $props();

  let shells = $state<ShellInfo[]>([]);
  let menuOpen = $state(false);
  let menuEl: HTMLDivElement | null = $state(null);

  $effect(() => {
    void loadShells().then((s) => (shells = s));
  });

  // Click-outside close. Bound once while the menu is open so we are not
  // listening globally when nothing is showing.
  $effect(() => {
    if (!menuOpen) return;
    function onDocPointer(e: PointerEvent) {
      if (!menuEl) return;
      if (menuEl.contains(e.target as Node)) return;
      menuOpen = false;
    }
    document.addEventListener('pointerdown', onDocPointer, true);
    return () => document.removeEventListener('pointerdown', onDocPointer, true);
  });

  function closeOne(id: string, e: MouseEvent) {
    e.stopPropagation();
    canvas.removeTerminal(id);
  }

  function closeAll() {
    canvas.removeAll();
  }

  function spawnWith(shellId: string) {
    menuOpen = false;
    onSpawn(shellId);
  }

  const defaultShellId = $derived(projectsStore.settings.defaultShell ?? '');
  const activeProject = $derived(projectsStore.activeProject);
  const spawnTooltip = $derived(
    activeProject
      ? `Spawn terminal in ${activeProject.name}`
      : 'Spawn terminal (in home dir — pin a project to override)'
  );
</script>

<aside class="flex h-full w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0a0e16]">
  <header class="flex items-center justify-between px-3 py-2.5 text-slate-400">
    <div class="flex items-center gap-2 text-sm font-semibold tracking-wide text-slate-200">
      <Anvil size={16} class="text-amber-400" />
      Anvil
    </div>
    <div class="flex items-center gap-1">
      <Tooltip label="Close all terminals">
        {#snippet trigger(props)}
          <button
            {...props}
            class="flex items-center rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
            disabled={canvas.list.length === 0}
            onclick={closeAll}
          >
            <Trash2 size={13} />
          </button>
        {/snippet}
      </Tooltip>

      <div bind:this={menuEl} class="relative flex items-center">
        <Tooltip label={spawnTooltip}>
          {#snippet trigger(props)}
            <button
              {...props}
              class="flex items-center gap-1 rounded-l bg-slate-700/60 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-600"
              onclick={() => onSpawn()}
            >
              <Plus size={12} />
              new
            </button>
          {/snippet}
        </Tooltip>
        <Tooltip label="Pick shell">
          {#snippet trigger(props)}
            <button
              {...props}
              class="flex items-center rounded-r border-l border-slate-800 bg-slate-700/60 px-1 py-0.5 text-slate-200 hover:bg-slate-600"
              onclick={() => (menuOpen = !menuOpen)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <ChevronDown size={12} />
            </button>
          {/snippet}
        </Tooltip>

        {#if menuOpen}
          <div
            role="menu"
            class="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded border border-slate-700 bg-[#0d1117] py-1 text-xs shadow-xl"
          >
            {#if shells.length === 0}
              <div class="px-3 py-1.5 text-slate-500">No shells detected.</div>
            {:else}
              {#each shells as s (s.id)}
                <button
                  type="button"
                  role="menuitem"
                  class="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800"
                  onclick={() => spawnWith(s.id)}
                >
                  <span class="truncate">{s.label}</span>
                  {#if s.id === defaultShellId}
                    <Check size={11} class="shrink-0 text-emerald-400" />
                  {/if}
                </button>
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </header>

  {#if activeProject}
    <Tooltip label="Click to unpin — new terminals will use home dir" side="bottom">
      {#snippet trigger(props)}
        <button
          {...props}
          type="button"
          class="flex w-full items-center gap-1.5 border-t border-slate-800/80 bg-emerald-500/5 px-3 py-1 text-left text-[11px] text-emerald-300/90 hover:bg-emerald-500/10"
          onclick={() => projectsStore.setActiveProject(null)}
          aria-label="Unpin {activeProject.name}"
        >
          <Pin size={10} class="shrink-0" />
          <span class="min-w-0 flex-1 truncate" title={activeProject.path}>
            {activeProject.name}
          </span>
        </button>
      {/snippet}
    </Tooltip>
  {/if}

  <ul class="flex-1 overflow-y-auto border-t border-slate-800/80">
    {#each canvas.list as tile (tile.id)}
      <li
        class="group flex w-full items-center border-l-2 hover:bg-slate-800/60"
        class:border-blue-400={canvas.selectedId === tile.id}
        class:border-transparent={canvas.selectedId !== tile.id}
      >
        <button
          class="flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left text-sm text-slate-300"
          onclick={() => onFocus(tile.id)}
        >
          <TerminalSquare size={14} class="shrink-0 text-slate-500" />
          <span class="min-w-0 flex-1 truncate">{tile.name}</span>
        </button>
        <!--
          X stays in the layout always (no opacity-0) so the user can always
          reach it without first hovering the row. Dim by default, brighten on
          hover. shrink-0 + reserved width keeps it clear of the truncated
          name above.
        -->
        <Tooltip label="Close terminal">
          {#snippet trigger(props)}
            <button
              {...props}
              class="mr-1 flex shrink-0 items-center rounded p-1 text-slate-600 hover:bg-red-500/20 hover:text-red-300 group-hover:text-slate-300"
              onclick={(e) => closeOne(tile.id, e)}
            >
              <X size={12} />
            </button>
          {/snippet}
        </Tooltip>
      </li>
    {/each}
    {#if canvas.list.length === 0}
      <li class="px-3 py-4 text-xs text-slate-600">
        Right-click the canvas to spawn a terminal.
      </li>
    {/if}
  </ul>

  <footer class="border-t border-slate-800 px-3 py-2 text-[10px] uppercase tracking-wider text-slate-600">
    v0.1 · {canvas.list.length} live
  </footer>
</aside>

<script lang="ts">
  import { tabs, type TabKind } from '../state/tabsState.svelte';
  import { Anvil, Plus, X, FolderKanban, LayoutGrid, Settings } from '@lucide/svelte';
  import Tooltip from '../ui/Tooltip.svelte';

  // Map each kind to its glyph so the bar reads at a glance.
  const ICONS = {
    projects: FolderKanban,
    canvas: LayoutGrid,
    settings: Settings
  } as const;

  let menuOpen = $state(false);

  // Drag-to-reorder state. Only the index travels — the actual mutation
  // happens in tabs.reorder on drop, so a cancelled drag leaves the bar
  // untouched.
  let dragFromIdx = $state<number | null>(null);
  let dropIdx = $state<number | null>(null);

  function onDragStart(idx: number, e: DragEvent) {
    dragFromIdx = idx;
    // Firefox refuses to start a drag without setData.
    e.dataTransfer?.setData('text/plain', String(idx));
  }

  function onDragOver(idx: number, e: DragEvent) {
    if (dragFromIdx === null) return;
    e.preventDefault();
    dropIdx = idx;
  }

  function onDrop(idx: number, e: DragEvent) {
    e.preventDefault();
    if (dragFromIdx === null) return;
    tabs.reorder(dragFromIdx, idx);
    dragFromIdx = null;
    dropIdx = null;
  }

  function onDragEnd() {
    dragFromIdx = null;
    dropIdx = null;
  }

  function openMenuTab(kind: TabKind) {
    tabs.openKind(kind);
    menuOpen = false;
  }
</script>

<div
  class="flex h-9 shrink-0 items-center gap-1 border-b border-slate-800 bg-[#0a0e16] px-2"
  role="tablist"
  aria-label="Workspace tabs"
>
  <div class="mr-1 flex items-center gap-1.5 pr-2 text-amber-400">
    <Anvil size={14} />
  </div>

  {#each tabs.tabs as tab, idx (tab.id)}
    {@const Icon = ICONS[tab.kind]}
    <div
      role="tab"
      tabindex="0"
      aria-selected={tabs.activeId === tab.id}
      class="group flex h-7 cursor-pointer items-center gap-1.5 rounded border px-2 text-xs"
      class:border-slate-700={tabs.activeId === tab.id}
      class:bg-slate-800={tabs.activeId === tab.id}
      class:text-slate-100={tabs.activeId === tab.id}
      class:border-transparent={tabs.activeId !== tab.id}
      class:text-slate-400={tabs.activeId !== tab.id}
      class:hover:bg-slate-800-50={tabs.activeId !== tab.id}
      class:ring-1={dropIdx === idx && dragFromIdx !== null}
      class:ring-blue-400={dropIdx === idx && dragFromIdx !== null}
      draggable="true"
      onclick={() => tabs.focus(tab.id)}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && tabs.focus(tab.id)}
      ondragstart={(e) => onDragStart(idx, e)}
      ondragover={(e) => onDragOver(idx, e)}
      ondrop={(e) => onDrop(idx, e)}
      ondragend={onDragEnd}
    >
      <Icon size={12} class="shrink-0" />
      <span class="select-none">{tab.title}</span>
      <Tooltip label="Close tab">
        {#snippet trigger(props)}
          <button
            {...props}
            class="ml-1 flex items-center rounded p-0.5 opacity-0 hover:bg-red-500/20 hover:text-red-300 group-hover:opacity-100"
            onclick={(e) => {
              e.stopPropagation();
              tabs.close(tab.id);
            }}
          >
            <X size={10} />
          </button>
        {/snippet}
      </Tooltip>
    </div>
  {/each}

  <div class="relative ml-1">
    <Tooltip label="Open tab">
      {#snippet trigger(props)}
        <button
          {...props}
          class="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          onclick={() => (menuOpen = !menuOpen)}
        >
          <Plus size={14} />
        </button>
      {/snippet}
    </Tooltip>
    {#if menuOpen}
      {@const closed = tabs.closedSingletons()}
      <div
        class="absolute left-0 top-8 z-50 min-w-[8rem] rounded border border-slate-700 bg-[#0d1117] py-1 text-xs shadow-lg"
        role="menu"
      >
        {#if closed.length === 0}
          <div class="px-3 py-1.5 text-slate-500">All tabs open</div>
        {:else}
          {#each closed as kind (kind)}
            {@const Icon = ICONS[kind]}
            <button
              class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-300 hover:bg-slate-800"
              onclick={() => openMenuTab(kind)}
            >
              <Icon size={12} />
              <span class="capitalize">{kind}</span>
            </button>
          {/each}
        {/if}
      </div>
    {/if}
  </div>
</div>

<script lang="ts">
  import { tabs, type TabKind, type Tab } from '../state/tabsState.svelte';
  import { Anvil, Plus, X, FolderKanban, LayoutGrid, Folder, Settings } from '@lucide/svelte';
  import Tooltip from '../ui/Tooltip.svelte';

  // Map each kind to its glyph so the bar reads at a glance. Project canvas
  // tabs share the 'canvas' kind but get a folder glyph so the user can tell
  // them apart from the generic Canvas tab at a glance.
  const KIND_ICONS = {
    projects: FolderKanban,
    canvas: LayoutGrid,
    settings: Settings
  } as const;

  function iconFor(tab: Tab) {
    // Project canvases (`canvas:<projectId>`) get a folder glyph so they read
    // as "this canvas belongs to a project". New scratch canvases
    // (`canvas:new:N`) and the default Canvas tab share the grid glyph.
    if (tab.kind === 'canvas' && tab.id.startsWith('canvas:') && !tab.id.startsWith('canvas:new:')) {
      return Folder;
    }
    return KIND_ICONS[tab.kind];
  }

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

  function openNewCanvas() {
    tabs.openNewCanvas();
    menuOpen = false;
  }

  // Inline rename state. Only one tab can be in edit mode at a time.
  let renamingId = $state<string | null>(null);
  let renameDraft = $state('');

  function startRename(tab: Tab) {
    renamingId = tab.id;
    renameDraft = tab.title;
  }

  function commitRename() {
    if (renamingId === null) return;
    tabs.renameTab(renamingId, renameDraft);
    renamingId = null;
    renameDraft = '';
  }

  function cancelRename() {
    renamingId = null;
    renameDraft = '';
  }

  function onRenameKey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRename();
    }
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
    {@const Icon = iconFor(tab)}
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
      {#if renamingId === tab.id}
        <!-- svelte-ignore a11y_autofocus -->
        <input
          type="text"
          bind:value={renameDraft}
          class="w-32 rounded border border-blue-500 bg-slate-900 px-1 text-xs text-slate-100 focus:outline-none"
          autofocus
          onclick={(e) => e.stopPropagation()}
          onkeydown={onRenameKey}
          onblur={commitRename}
        />
      {:else}
        <span
          role="button"
          tabindex="-1"
          class="select-none"
          title="Double-click to rename"
          ondblclick={(e) => {
            e.stopPropagation();
            startRename(tab);
          }}
        >
          {tab.title}
        </span>
      {/if}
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
      {@const history = tabs.closedHistory}
      <div
        class="absolute left-0 top-8 z-50 min-w-[14rem] rounded border border-slate-700 bg-[#0d1117] py-1 text-xs shadow-lg"
        role="menu"
      >
        <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-slate-500">New</div>
        <button
          class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800"
          onclick={openNewCanvas}
        >
          <LayoutGrid size={12} class="text-emerald-400" />
          <span>New canvas</span>
        </button>

        <div class="my-1 border-t border-slate-800"></div>

        <div class="px-3 py-1 text-[10px] uppercase tracking-wider text-slate-500">
          Open tab
        </div>
        {#if closed.length === 0}
          <div class="px-3 py-1.5 text-slate-600">All built-in tabs open</div>
        {:else}
          {#each closed as kind (kind)}
            {@const Icon = KIND_ICONS[kind]}
            <button
              class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-300 hover:bg-slate-800"
              onclick={() => openMenuTab(kind)}
            >
              <Icon size={12} />
              <span class="capitalize">{kind}</span>
            </button>
          {/each}
        {/if}

        {#if history.length > 0}
          <div class="my-1 border-t border-slate-800"></div>
          <div
            class="flex items-center justify-between px-3 py-1 text-[10px] uppercase tracking-wider text-slate-500"
          >
            <span>Recently closed</span>
            <span class="font-mono normal-case tracking-normal text-slate-600">Ctrl+Shift+T</span>
          </div>
          {#each history as tab (tab.id)}
            {@const Icon = iconFor(tab)}
            <button
              class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-300 hover:bg-slate-800"
              onclick={() => {
                tabs.reopenClosed(tab.id);
                menuOpen = false;
              }}
            >
              <Icon size={12} class="shrink-0 text-slate-500" />
              <span class="min-w-0 flex-1 truncate">{tab.title}</span>
            </button>
          {/each}
        {/if}
      </div>
    {/if}
  </div>
</div>

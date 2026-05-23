<script lang="ts">
  import { onMount } from 'svelte';
  import { Plus, FolderKanban, AlertTriangle, Search, X } from '@lucide/svelte';
  import { projectsStore } from '../state/projectsState.svelte';
  import ProjectCard from './ProjectCard.svelte';
  import AddProjectDialog from './AddProjectDialog.svelte';

  let dialogOpen = $state(false);

  // DnD state lives at the parent so every card sees a consistent view of
  // which is the source and which the target. We only persist on drop, not on
  // every hover-step — that keeps disk writes to one per gesture.
  let draggingId = $state<string | null>(null);
  let dragOverId = $state<string | null>(null);
  let dragOverEdge = $state<'before' | 'after' | null>(null);

  // Search/filter — purely a Projects-pane UI concern, so we keep the query
  // local rather than putting it on the global store. Case-insensitive
  // substring match across name + path so `frontend` finds `~/code/x/frontend`
  // too. URL and commands are intentionally excluded so the result list does
  // not surprise — what you see on the card is what you can search.
  let query = $state('');
  let searchInput: HTMLInputElement | null = $state(null);
  const trimmedQuery = $derived(query.trim().toLowerCase());
  const filtering = $derived(trimmedQuery.length > 0);
  const filteredProjects = $derived.by(() => {
    if (!filtering) return projectsStore.projects;
    return projectsStore.projects.filter((p) => {
      return (
        p.name.toLowerCase().includes(trimmedQuery) ||
        p.path.toLowerCase().includes(trimmedQuery)
      );
    });
  });

  onMount(() => {
    if (!projectsStore.loaded) void projectsStore.load();

    // `/` focuses the search input — matches GitHub / Vim muscle memory.
    // Skip when the user is already typing in another input/textarea or the
    // dialog is open, so we don't steal keystrokes mid-rename.
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== '/') return;
      if (dialogOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      searchInput?.focus();
      searchInput?.select();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      query = '';
      (e.currentTarget as HTMLInputElement).blur();
    }
  }

  function onCardDragStart(id: string, e: DragEvent) {
    draggingId = id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      // Some browsers need *some* data on the transfer or the drop never fires.
      e.dataTransfer.setData('text/plain', id);
    }
  }

  function onCardDragOver(id: string, e: DragEvent) {
    if (!draggingId || draggingId === id) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    // Edge is computed from the cursor's horizontal position relative to the
    // card's midpoint — left half = "before", right half = "after".
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const edge: 'before' | 'after' = e.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
    if (dragOverId !== id || dragOverEdge !== edge) {
      dragOverId = id;
      dragOverEdge = edge;
    }
  }

  function onCardDragLeave(id: string, e: DragEvent) {
    // Only clear when the cursor truly leaves the card — dragleave fires on
    // every child enter, so guard via relatedTarget containment.
    const next = e.relatedTarget as Node | null;
    if (!next || !(e.currentTarget as HTMLElement).contains(next)) {
      if (dragOverId === id) {
        dragOverId = null;
        dragOverEdge = null;
      }
    }
  }

  function onCardDrop(id: string, e: DragEvent) {
    e.preventDefault();
    const src = draggingId;
    const edge = dragOverEdge;
    draggingId = null;
    dragOverId = null;
    dragOverEdge = null;
    if (!src || src === id || !edge) return;

    const ids = projectsStore.projects.map((p) => p.id);
    const fromIdx = ids.indexOf(src);
    if (fromIdx < 0) return;
    ids.splice(fromIdx, 1);
    let toIdx = ids.indexOf(id);
    if (toIdx < 0) return;
    if (edge === 'after') toIdx += 1;
    ids.splice(toIdx, 0, src);
    void projectsStore.reorder(ids);
  }

  function onCardDragEnd() {
    draggingId = null;
    dragOverId = null;
    dragOverEdge = null;
  }
</script>

<div class="flex h-full w-full flex-col bg-[#0b0f17]">
  <header
    class="flex items-center gap-3 border-b border-slate-800 px-5 py-3"
  >
    <div class="flex items-center gap-2 text-slate-200">
      <FolderKanban size={16} class="text-amber-400" />
      <h1 class="text-sm font-semibold">Projects</h1>
      <span class="text-xs text-slate-500">
        {#if filtering}
          · {filteredProjects.length} of {projectsStore.projects.length}
        {:else}
          · {projectsStore.projects.length}
        {/if}
      </span>
    </div>

    <!--
      Search input sits between title and the new-project CTA. Always visible
      (rather than expand-from-icon) so the `/` shortcut hint is discoverable
      and the input never reflows when activated.
    -->
    <div class="relative ml-auto flex w-64 max-w-[40%] items-center">
      <Search size={12} class="pointer-events-none absolute left-2 text-slate-500" />
      <input
        bind:this={searchInput}
        bind:value={query}
        type="text"
        placeholder="Filter projects…"
        aria-label="Filter projects"
        class="w-full rounded border border-slate-700 bg-slate-900 py-1 pl-7 pr-12 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        onkeydown={onSearchKey}
      />
      {#if filtering}
        <button
          type="button"
          aria-label="Clear filter"
          class="absolute right-1 flex items-center rounded p-0.5 text-slate-500 hover:bg-slate-700 hover:text-slate-200"
          onclick={() => {
            query = '';
            searchInput?.focus();
          }}
        >
          <X size={11} />
        </button>
      {:else}
        <kbd
          aria-hidden="true"
          class="pointer-events-none absolute right-1.5 rounded border border-slate-700 bg-slate-800/80 px-1 font-mono text-[10px] text-slate-500"
        >/</kbd>
      {/if}
    </div>

    <button
      class="flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
      onclick={() => (dialogOpen = true)}
    >
      <Plus size={12} />
      New project
    </button>
  </header>

  {#if projectsStore.error}
    <div
      class="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-200"
    >
      <AlertTriangle size={12} />
      <span class="flex-1">{projectsStore.error}</span>
      <button
        class="rounded px-2 py-0.5 text-amber-100 hover:bg-amber-500/20"
        onclick={() => void projectsStore.load()}
      >
        Retry
      </button>
    </div>
  {/if}

  <div class="flex-1 overflow-y-auto p-4">
    {#if !projectsStore.loaded}
      <p class="text-sm text-slate-500">Loading…</p>
    {:else if projectsStore.projects.length === 0}
      <div
        class="flex h-full min-h-[40vh] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-10 text-center"
      >
        <FolderKanban size={28} class="mb-3 text-slate-700" />
        <h2 class="mb-1 text-sm font-medium text-slate-300">No projects yet</h2>
        <p class="mb-4 max-w-sm text-xs text-slate-500">
          Drag a folder onto the window, or add one manually for one-click access to an editor, terminal in cwd, and the file manager.
        </p>
        <button
          class="flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          onclick={() => (dialogOpen = true)}
        >
          <Plus size={12} />
          Add manually
        </button>
      </div>
    {:else if filteredProjects.length === 0}
      <!--
        Filter matched nothing. We keep the empty-state visually distinct from
        the never-added state so the user can tell at a glance whether they
        have zero projects vs. a filter that's hiding everything.
      -->
      <div
        class="flex h-full min-h-[30vh] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-10 text-center"
      >
        <Search size={22} class="mb-3 text-slate-700" />
        <h2 class="mb-1 text-sm font-medium text-slate-300">No matches</h2>
        <p class="mb-4 max-w-sm text-xs text-slate-500">
          Nothing matches <span class="font-mono text-slate-400">"{query}"</span>. Try a shorter
          fragment or clear the filter.
        </p>
        <button
          class="rounded border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
          onclick={() => {
            query = '';
            searchInput?.focus();
          }}
        >
          Clear filter
        </button>
      </div>
    {:else}
      <div
        role="list"
        aria-label="Projects"
        class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
      >
        {#each filteredProjects as project (project.id)}
          <!--
            DnD handlers are no-ops while filtering. Reordering a partial view
            would let the user's drop position diverge from the persisted
            order in confusing ways, so we pass null/undefined and let
            ProjectCard hide the grip handle via dragArmed.
          -->
          <ProjectCard
            {project}
            dragging={!filtering && draggingId === project.id}
            dropEdge={!filtering && dragOverId === project.id ? dragOverEdge : null}
            onDragStart={filtering ? undefined : (e) => onCardDragStart(project.id, e)}
            onDragOver={filtering ? undefined : (e) => onCardDragOver(project.id, e)}
            onDragLeave={filtering ? undefined : (e) => onCardDragLeave(project.id, e)}
            onDrop={filtering ? undefined : (e) => onCardDrop(project.id, e)}
            onDragEnd={filtering ? undefined : onCardDragEnd}
          />
        {/each}
      </div>
    {/if}
  </div>
</div>

{#if dialogOpen}
  <AddProjectDialog onClose={() => (dialogOpen = false)} />
{/if}

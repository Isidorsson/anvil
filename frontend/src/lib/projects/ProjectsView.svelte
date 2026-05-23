<script lang="ts">
  import { onMount } from 'svelte';
  import { Plus, FolderKanban, AlertTriangle } from '@lucide/svelte';
  import { projectsStore } from '../state/projectsState.svelte';
  import ProjectCard from './ProjectCard.svelte';
  import AddProjectDialog from './AddProjectDialog.svelte';

  let dialogOpen = $state(false);

  onMount(() => {
    if (!projectsStore.loaded) void projectsStore.load();
  });
</script>

<div class="flex h-full w-full flex-col bg-[#0b0f17]">
  <header
    class="flex items-center justify-between border-b border-slate-800 px-5 py-3"
  >
    <div class="flex items-center gap-2 text-slate-200">
      <FolderKanban size={16} class="text-amber-400" />
      <h1 class="text-sm font-semibold">Projects</h1>
      <span class="text-xs text-slate-500">· {projectsStore.projects.length}</span>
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

  <div class="flex-1 overflow-y-auto p-5">
    {#if !projectsStore.loaded}
      <p class="text-sm text-slate-500">Loading…</p>
    {:else if projectsStore.projects.length === 0}
      <div
        class="flex h-full min-h-[40vh] flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-10 text-center"
      >
        <FolderKanban size={28} class="mb-3 text-slate-700" />
        <h2 class="mb-1 text-sm font-medium text-slate-300">No projects yet</h2>
        <p class="mb-4 max-w-sm text-xs text-slate-500">
          Add a directory to get one-click access to an editor, terminal in cwd, and the file manager.
        </p>
        <button
          class="flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          onclick={() => (dialogOpen = true)}
        >
          <Plus size={12} />
          Add your first project
        </button>
      </div>
    {:else}
      <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {#each projectsStore.projects as project (project.id)}
          <ProjectCard {project} />
        {/each}
      </div>
    {/if}
  </div>
</div>

{#if dialogOpen}
  <AddProjectDialog onClose={() => (dialogOpen = false)} />
{/if}

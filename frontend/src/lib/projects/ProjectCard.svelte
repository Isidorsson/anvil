<script lang="ts">
  import { Code2, FolderOpen, TerminalSquare, Trash2, Pencil, Check, X } from '@lucide/svelte';
  import { openInEditor, revealInExplorer, type Project } from '../ipc/wails';
  import { projectsStore } from '../state/projectsState.svelte';
  import { canvasOps } from '../canvas/canvasOps.svelte';

  interface Props {
    project: Project;
  }

  let { project }: Props = $props();

  let editing = $state(false);
  let draftName = $state('');
  let busyEditor = $state(false);
  let busyTerm = $state(false);

  function startEdit() {
    draftName = project.name;
    editing = true;
  }

  async function saveEdit() {
    const next = draftName.trim();
    editing = false;
    if (!next || next === project.name) return;
    await projectsStore.rename(project.id, next);
  }

  async function doOpenEditor() {
    busyEditor = true;
    try {
      await openInEditor(project.id);
    } catch (err) {
      // Surface to global store error so the user gets a clear message.
      projectsStore.error = err instanceof Error ? err.message : String(err);
    } finally {
      busyEditor = false;
    }
  }

  async function doOpenTerminal() {
    busyTerm = true;
    try {
      await canvasOps.openTerminalInCwd(project.path);
    } finally {
      busyTerm = false;
    }
  }

  async function doReveal() {
    try {
      await revealInExplorer(project.id);
    } catch (err) {
      projectsStore.error = err instanceof Error ? err.message : String(err);
    }
  }

  async function doRemove() {
    // No confirm dialog — Remove only forgets the entry; the directory stays.
    await projectsStore.remove(project.id);
  }
</script>

<div
  class="group flex flex-col rounded-lg border border-slate-800 bg-[#0d1117] p-4 transition hover:border-slate-700"
>
  <div class="mb-2 flex items-start justify-between gap-2">
    {#if editing}
      <input
        type="text"
        bind:value={draftName}
        class="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
        onkeydown={(e) => {
          if (e.key === 'Enter') saveEdit();
          if (e.key === 'Escape') (editing = false);
        }}
      />
      <button class="rounded p-1 text-emerald-400 hover:bg-slate-800" onclick={saveEdit} title="Save">
        <Check size={14} />
      </button>
      <button class="rounded p-1 text-slate-500 hover:bg-slate-800" onclick={() => (editing = false)} title="Cancel">
        <X size={14} />
      </button>
    {:else}
      <h3 class="truncate text-sm font-semibold text-slate-100" title={project.name}>{project.name}</h3>
      <div class="flex shrink-0 gap-1 opacity-0 transition group-hover:opacity-100">
        <button
          class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          onclick={startEdit}
          title="Rename"
        >
          <Pencil size={12} />
        </button>
        <button
          class="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
          onclick={doRemove}
          title="Remove from list"
        >
          <Trash2 size={12} />
        </button>
      </div>
    {/if}
  </div>

  <p class="mb-4 truncate font-mono text-[11px] text-slate-500" title={project.path}>
    {project.path}
  </p>

  <div class="mt-auto grid grid-cols-3 gap-1.5">
    <button
      class="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-1.5 text-xs text-slate-100 hover:bg-slate-700 disabled:opacity-40"
      onclick={doOpenEditor}
      disabled={busyEditor}
      title="Open in configured editor"
    >
      <Code2 size={12} />
      <span class="truncate">Editor</span>
    </button>
    <button
      class="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-1.5 text-xs text-slate-100 hover:bg-slate-700 disabled:opacity-40"
      onclick={doOpenTerminal}
      disabled={busyTerm}
      title="Spawn terminal at this directory"
    >
      <TerminalSquare size={12} />
      <span class="truncate">Terminal</span>
    </button>
    <button
      class="flex items-center justify-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-1.5 text-xs text-slate-100 hover:bg-slate-700"
      onclick={doReveal}
      title="Reveal in file manager"
    >
      <FolderOpen size={12} />
      <span class="truncate">Reveal</span>
    </button>
  </div>
</div>

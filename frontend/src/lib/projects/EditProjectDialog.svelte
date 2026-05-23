<script lang="ts">
  import { Plus, Trash2, X, GripVertical } from '@lucide/svelte';
  import { projectsStore } from '../state/projectsState.svelte';
  import type { Project, ProjectCommand } from '../ipc/wails';
  import Tooltip from '../ui/Tooltip.svelte';
  import { toast } from '../ui/toast';

  interface Props {
    project: Project;
    onClose: () => void;
  }

  let { project, onClose }: Props = $props();

  // Dialog is remounted on open via {#if} in ProjectCard, so capturing initial
  // prop value here is intentional — that's the snapshot we mutate locally
  // until Save commits it back.
  // svelte-ignore state_referenced_locally
  let url = $state(project.url ?? '');
  // svelte-ignore state_referenced_locally
  let commands = $state<ProjectCommand[]>(
    (project.commands ?? []).map((c) => ({ ...c }))
  );
  let saving = $state(false);

  function addRow() {
    commands = [...commands, { id: '', label: '', cmd: '' }];
  }

  function removeRow(idx: number) {
    commands = commands.filter((_, i) => i !== idx);
  }

  async function save(e: Event) {
    e.preventDefault();
    if (saving) return;
    saving = true;
    await projectsStore.setURL(project.id, url.trim());
    // Backend drops rows with empty label/cmd so partial drafts vanish on
    // save; explicit feedback isn't really needed.
    await projectsStore.setCommands(
      project.id,
      commands.filter((c) => c.label.trim() && c.cmd.trim())
    );
    saving = false;
    if (!projectsStore.error) {
      toast.success('Saved', project.name);
      onClose();
    } else {
      toast.error('Save failed', projectsStore.error);
    }
  }

  function onBackdrop(e: MouseEvent) {
    if (e.target === e.currentTarget) onClose();
  }
</script>

<div
  class="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
  role="presentation"
  onclick={onBackdrop}
>
  <form
    onsubmit={save}
    class="w-full max-w-lg rounded-md border border-slate-700 bg-[#0d1117] p-4 shadow-2xl"
  >
    <div class="mb-3 flex items-center justify-between">
      <h2 class="truncate text-sm font-semibold text-slate-100">Edit · {project.name}</h2>
      <Tooltip label="Close">
        {#snippet trigger(props)}
          <button
            {...props}
            type="button"
            class="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
            onclick={onClose}
          >
            <X size={14} />
          </button>
        {/snippet}
      </Tooltip>
    </div>

    <section class="mb-4">
      <label class="block text-xs text-slate-400">
        Dev URL
        <input
          type="text"
          bind:value={url}
          placeholder="http://localhost:5173"
          class="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </label>
      <p class="mt-1 text-[10px] text-slate-500">Globe icon on card opens this in the OS browser.</p>
    </section>

    <section>
      <div class="mb-1 flex items-center justify-between">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Saved commands
        </h3>
        <button
          type="button"
          onclick={addRow}
          class="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
        >
          <Plus size={10} /> Add
        </button>
      </div>
      <p class="mb-2 text-[10px] text-slate-500">
        Each command spawns a terminal at the project path and types the command in once the shell is ready.
      </p>

      {#if commands.length === 0}
        <p class="rounded border border-dashed border-slate-800 py-3 text-center text-xs text-slate-600">
          No commands yet.
        </p>
      {:else}
        <ul class="space-y-1.5">
          {#each commands as c, idx (idx)}
            <li class="flex items-center gap-1.5">
              <GripVertical size={12} class="shrink-0 text-slate-700" />
              <input
                type="text"
                bind:value={c.label}
                placeholder="dev"
                class="w-24 shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <input
                type="text"
                bind:value={c.cmd}
                placeholder="bun run dev"
                class="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <Tooltip label="Remove">
                {#snippet trigger(props)}
                  <button
                    {...props}
                    type="button"
                    onclick={() => removeRow(idx)}
                    class="rounded p-1 text-slate-500 hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 size={12} />
                  </button>
                {/snippet}
              </Tooltip>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <div class="mt-5 flex justify-end gap-2">
      <button
        type="button"
        onclick={onClose}
        class="rounded px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={saving}
        class="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
      >
        {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  </form>
</div>

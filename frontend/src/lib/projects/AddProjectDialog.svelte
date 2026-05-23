<script lang="ts">
  import { pickDirectory } from '../ipc/wails';
  import { projectsStore } from '../state/projectsState.svelte';
  import { FolderOpen, X } from '@lucide/svelte';
  import Tooltip from '../ui/Tooltip.svelte';
  import { toast } from '../ui/toast';

  interface Props {
    onClose: () => void;
  }

  let { onClose }: Props = $props();

  let name = $state('');
  let path = $state('');
  let working = $state(false);
  let localError = $state<string | null>(null);

  async function browse() {
    try {
      const picked = await pickDirectory();
      if (picked) {
        path = picked;
        // Auto-fill name from folder when the user hasn't typed one yet.
        if (!name.trim()) {
          const last = picked.split(/[\\/]/).filter(Boolean).pop();
          if (last) name = last;
        }
      }
    } catch (err) {
      localError = err instanceof Error ? err.message : String(err);
    }
  }

  async function submit(e: Event) {
    e.preventDefault();
    if (working) return;
    localError = null;
    working = true;
    const created = await projectsStore.add(name, path);
    working = false;
    if (created) {
      toast.success('Project added', created.name);
      onClose();
    } else {
      localError = projectsStore.error;
      if (localError) toast.error('Could not add project', localError);
    }
  }

  function onBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget) onClose();
  }
</script>

<div
  class="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
  role="presentation"
  onclick={onBackdropClick}
>
  <form
    onsubmit={submit}
    class="w-full max-w-md rounded-md border border-slate-700 bg-[#0d1117] p-4 shadow-2xl"
  >
    <div class="mb-3 flex items-center justify-between">
      <h2 class="text-sm font-semibold text-slate-100">Add project</h2>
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

    <label class="mb-2 block text-xs text-slate-400">
      Name
      <input
        type="text"
        bind:value={name}
        placeholder="(defaults to folder name)"
        class="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
      />
    </label>

    <label class="mb-2 block text-xs text-slate-400">
      Path
      <div class="mt-1 flex gap-1">
        <input
          type="text"
          bind:value={path}
          placeholder="C:\path\to\project"
          required
          class="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
        />
        <button
          type="button"
          onclick={browse}
          class="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 text-xs text-slate-200 hover:bg-slate-700"
          title="Browse"
        >
          <FolderOpen size={12} /> Browse
        </button>
      </div>
    </label>

    {#if localError}
      <p class="mt-2 text-xs text-red-400">{localError}</p>
    {/if}

    <div class="mt-4 flex justify-end gap-2">
      <button
        type="button"
        onclick={onClose}
        class="rounded px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={working || !path.trim()}
        class="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
      >
        {working ? 'Adding…' : 'Add'}
      </button>
    </div>
  </form>
</div>

<script lang="ts">
  import { onMount } from 'svelte';
  import { Settings as SettingsIcon, Save, AlertTriangle, TerminalSquare } from '@lucide/svelte';
  import { projectsStore } from '../state/projectsState.svelte';
  import { canvasOps } from '../canvas/canvasOps.svelte';
  import type { ShellInfo } from '../ipc/wails';

  let editorCommand = $state('');
  let defaultShell = $state('');
  let shells = $state<ShellInfo[]>([]);
  let saving = $state(false);
  let savedFlash = $state(false);

  // Mirror the persisted setting into the local input. We only sync on
  // load — once the user types, we stop overwriting their draft until they
  // save or reload the tab.
  let initialised = false;
  $effect(() => {
    if (!initialised && projectsStore.loaded) {
      editorCommand = projectsStore.settings.editorCommand;
      defaultShell = projectsStore.settings.defaultShell ?? '';
      initialised = true;
    }
  });

  onMount(() => {
    if (!projectsStore.loaded) void projectsStore.load();
    void canvasOps.loadShells().then((s) => (shells = s));
  });

  async function save(e: Event) {
    e.preventDefault();
    saving = true;
    await projectsStore.saveSettings({
      editorCommand: editorCommand.trim(),
      defaultShell: defaultShell
    });
    saving = false;
    if (!projectsStore.error) {
      // Reflect the canonical (possibly default-fallback'd) value the store
      // wrote back. This catches the empty-string-resets-to-`code` case.
      editorCommand = projectsStore.settings.editorCommand;
      defaultShell = projectsStore.settings.defaultShell ?? '';
      savedFlash = true;
      setTimeout(() => (savedFlash = false), 1500);
    }
  }

  const SUGGESTIONS = [
    { cmd: 'code', label: 'VS Code' },
    { cmd: 'cursor', label: 'Cursor' },
    { cmd: 'code-insiders', label: 'VS Code Insiders' },
    { cmd: 'subl', label: 'Sublime Text' },
    { cmd: 'idea', label: 'IntelliJ IDEA' },
    { cmd: 'nvim', label: 'Neovim' }
  ];
</script>

<div class="flex h-full w-full flex-col overflow-y-auto bg-[#0b0f17]">
  <header class="flex items-center gap-2 border-b border-slate-800 px-5 py-3 text-slate-200">
    <SettingsIcon size={16} class="text-amber-400" />
    <h1 class="text-sm font-semibold">Settings</h1>
  </header>

  {#if projectsStore.error}
    <div class="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-200">
      <AlertTriangle size={12} />
      <span>{projectsStore.error}</span>
    </div>
  {/if}

  <form onsubmit={save} class="mx-auto w-full max-w-xl space-y-6 p-5">
    <section>
      <h2 class="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
        Editor
      </h2>
      <p class="mb-2 text-xs text-slate-400">
        Command Anvil runs when you hit "Editor" on a project card. The project path is appended automatically. Must be on PATH.
      </p>
      <input
        type="text"
        bind:value={editorCommand}
        placeholder="code"
        class="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
      />
      <div class="mt-2 flex flex-wrap gap-1.5">
        {#each SUGGESTIONS as s (s.cmd)}
          <button
            type="button"
            class="rounded border border-slate-700 bg-slate-800/60 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
            onclick={() => (editorCommand = s.cmd)}
          >
            {s.label} <span class="text-slate-500">({s.cmd})</span>
          </button>
        {/each}
      </div>
    </section>

    <section>
      <h2 class="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
        <TerminalSquare size={12} /> Default shell
      </h2>
      <p class="mb-2 text-xs text-slate-400">
        Used when you hit "+ new" or open a project terminal. Pick from shells
        detected on PATH; use the caret next to "+ new" in the sidebar to spawn
        a one-off in a different shell.
      </p>
      <select
        bind:value={defaultShell}
        class="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
      >
        <option value="">Auto (first detected)</option>
        {#each shells as s (s.id)}
          <option value={s.id}>{s.label} — {s.path}</option>
        {/each}
      </select>
      {#if shells.length === 0}
        <p class="mt-2 text-[11px] text-amber-300/80">
          No shells detected yet. Anvil probes PATH on startup; if this list is
          empty, restart the app once your terminal is on PATH.
        </p>
      {/if}
    </section>

    <div class="flex items-center gap-3">
      <button
        type="submit"
        disabled={saving}
        class="flex items-center gap-1 rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
      >
        <Save size={12} />
        {saving ? 'Saving…' : 'Save'}
      </button>
      {#if savedFlash}
        <span class="text-xs text-emerald-400">Saved.</span>
      {/if}
    </div>
  </form>
</div>

<script lang="ts">
  // Rebindable shortcut table. Grouped by category for skimmability.

  import { RotateCcw, Keyboard, Search, X } from '@lucide/svelte';
  import { ACTIONS, type ActionCategory } from '../../keybindings/registry';
  import { keybindings } from '../../keybindings/store.svelte';
  import KeybindingCapture from '../../keybindings/KeybindingCapture.svelte';

  // Stable category order so the sections don't reshuffle between renders.
  const CATEGORY_ORDER: ActionCategory[] = ['Palette', 'Tabs', 'Tile', 'Canvas', 'Terminal'];

  let query = $state('');
  const trimmed = $derived(query.trim().toLowerCase());
  const filtering = $derived(trimmed.length > 0);

  // Recompute groups whenever the filter changes. Cheap — ACTIONS is a small
  // static list, so reallocating per keystroke is fine.
  const groups = $derived.by(() => {
    const out: Array<{ category: ActionCategory; actions: typeof ACTIONS }> = [];
    for (const cat of CATEGORY_ORDER) {
      const acts = ACTIONS.filter((a) => {
        if (a.category !== cat) return false;
        if (!filtering) return true;
        // Match across label, description, and the effective spec string so
        // searching for "Ctrl+P" finds the palette binding.
        const spec = keybindings.effectiveString(a.id).toLowerCase();
        return (
          a.label.toLowerCase().includes(trimmed) ||
          (a.description ?? '').toLowerCase().includes(trimmed) ||
          spec.includes(trimmed)
        );
      });
      if (acts.length > 0) out.push({ category: cat, actions: acts });
    }
    return out;
  });

  function resetAll() {
    void keybindings.resetAll();
  }
</script>

<div class="space-y-3">
  <div class="flex items-center justify-between gap-3">
    <h2 class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
      <Keyboard size={12} /> Keybindings
    </h2>
    <button
      type="button"
      onclick={resetAll}
      class="flex items-center gap-1 rounded border border-slate-700 bg-slate-800/60 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
    >
      <RotateCcw size={10} /> Reset all
    </button>
  </div>

  <p class="text-xs text-slate-400">
    Click a shortcut to rebind. Press Esc during capture to cancel. Use the
    <kbd class="rounded border border-slate-700 bg-slate-800/80 px-1 font-mono text-[10px] text-slate-400">×</kbd>
    to unbind, or <kbd class="rounded border border-slate-700 bg-slate-800/80 px-1 font-mono text-[10px] text-slate-400">↺</kbd>
    to restore the default. <span class="font-mono text-slate-500">CmdOrCtrl</span>
    maps to <span class="font-mono text-slate-500">Ctrl</span> on Windows/Linux,
    <span class="font-mono text-slate-500">Cmd</span> on macOS.
  </p>

  <div class="relative">
    <Search size={12} class="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
    <input
      type="text"
      bind:value={query}
      placeholder="Filter actions or shortcuts…"
      aria-label="Filter keybindings"
      class="w-full rounded border border-slate-700 bg-slate-900 py-1 pl-7 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
    />
    {#if filtering}
      <button
        type="button"
        aria-label="Clear filter"
        class="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500 hover:bg-slate-700 hover:text-slate-200"
        onclick={() => (query = '')}
      >
        <X size={11} />
      </button>
    {/if}
  </div>

  {#if groups.length === 0}
    <div class="rounded border border-dashed border-slate-800 py-8 text-center text-xs text-slate-600">
      No actions match <span class="font-mono text-slate-400">"{query}"</span>.
    </div>
  {:else}
    {#each groups as group (group.category)}
      <div class="rounded-md border border-slate-800 bg-[#0d1117]/60">
        <div class="border-b border-slate-800 px-3 py-1.5 text-[10px] uppercase tracking-wider text-slate-500">
          {group.category}
        </div>
        <ul class="divide-y divide-slate-800/60">
          {#each group.actions as action (action.id)}
            <li class="flex items-center gap-3 px-3 py-2">
              <div class="min-w-0 flex-1">
                <div class="text-xs text-slate-200">{action.label}</div>
                {#if action.description}
                  <div class="text-[10px] text-slate-500">{action.description}</div>
                {/if}
              </div>
              <KeybindingCapture actionId={action.id} />
            </li>
          {/each}
        </ul>
      </div>
    {/each}
  {/if}
</div>

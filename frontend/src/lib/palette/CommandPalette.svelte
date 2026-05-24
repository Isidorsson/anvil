<script lang="ts">
  // Modal palette: fuzzy-filter results across tabs, projects, project
  // commands, live terminals, and shell spawns. Mounted once at the App
  // root; visibility is driven by the module-level palette store.
  //
  // Keyboard model:
  //   - Up/Down moves the highlight; PageUp/Down jumps 5 rows.
  //   - Enter runs the highlighted item's action (then closes).
  //   - Escape closes without running anything.
  //   - Tab and Shift+Tab also move the highlight, so the user can keep
  //     hands on the home row.

  import { Search, X } from '@lucide/svelte';
  import { palette } from './paletteState.svelte';
  import { buildItems, type PaletteItem } from './sources';
  import { fuzzyScoreMulti } from './fuzzy';
  import { toast } from '../ui/toast';

  // Per-open snapshot. Rebuilt every time the modal opens so renames /
  // spawns / new projects show up without us subscribing to anything.
  let items = $state<PaletteItem[]>([]);
  let query = $state('');
  let highlight = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);
  let listEl = $state<HTMLDivElement | null>(null);

  // Sync the open/close lifecycle. When the store flips open, snapshot the
  // items and focus the input. When it flips closed, clear the local state so
  // the next open is a fresh palette.
  $effect(() => {
    if (palette.isOpen) {
      items = buildItems(palette.mode);
      query = palette.initialQuery;
      highlight = 0;
      queueMicrotask(() => {
        inputEl?.focus();
        inputEl?.select();
      });
    } else {
      query = '';
      items = [];
      highlight = 0;
    }
  });

  // Score + sort. Empty query keeps the natural source order so the user can
  // skim categories without typing.
  const ranked = $derived.by(() => {
    if (!items.length) return [];
    if (!query.trim()) return items.slice(0, 80);
    const q = query.trim();
    const scored: Array<{ item: PaletteItem; score: number }> = [];
    for (const item of items) {
      const s = fuzzyScoreMulti(q, item.label, item.detail ?? '', item.keywords ?? '');
      if (s === null) continue;
      scored.push({ item, score: s });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 80).map((x) => x.item);
  });

  // Clamp highlight whenever the result set shrinks (e.g. user typed more
  // characters) so the cursor doesn't dangle past the end of the list.
  $effect(() => {
    if (highlight >= ranked.length) highlight = Math.max(0, ranked.length - 1);
  });

  function moveHighlight(delta: number) {
    if (ranked.length === 0) return;
    const next = (highlight + delta + ranked.length) % ranked.length;
    highlight = next;
    // Scroll the new selection into view. Querying by id is cheap here —
    // the visible list is capped at 80 rows.
    queueMicrotask(() => {
      const row = listEl?.querySelector(`[data-palette-idx="${next}"]`);
      if (row && 'scrollIntoView' in row) {
        (row as HTMLElement).scrollIntoView({ block: 'nearest' });
      }
    });
  }

  async function runItem(item: PaletteItem) {
    palette.close();
    try {
      await item.action();
    } catch (err) {
      toast.error('Action failed', err instanceof Error ? err.message : String(err));
    }
  }

  function onInputKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      moveHighlight(1);
    } else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
      e.preventDefault();
      moveHighlight(-1);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      moveHighlight(5);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      moveHighlight(-5);
    } else if (e.key === 'Home') {
      e.preventDefault();
      highlight = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      highlight = Math.max(0, ranked.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = ranked[highlight];
      if (item) void runItem(item);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      palette.close();
    }
  }

  function onBackdrop(e: MouseEvent) {
    if (e.target === e.currentTarget) palette.close();
  }
</script>

{#if palette.isOpen}
  <div
    class="fixed inset-0 z-[400] flex items-start justify-center bg-black/50 p-4 pt-[12vh]"
    role="presentation"
    onclick={onBackdrop}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      class="flex w-full max-w-xl flex-col overflow-hidden rounded-lg border border-slate-700 bg-[#0d1117] shadow-2xl"
    >
      <div class="flex items-center gap-2 border-b border-slate-800 px-3 py-2">
        <Search size={14} class="shrink-0 text-slate-500" />
        <input
          bind:this={inputEl}
          bind:value={query}
          type="text"
          placeholder={palette.mode === 'commands'
            ? 'Run a command…'
            : 'Search projects, terminals, tabs…'}
          aria-label="Palette filter"
          class="min-w-0 flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          onkeydown={onInputKeydown}
        />
        <span class="hidden text-[10px] text-slate-600 sm:inline">
          ↑↓ navigate · Enter run · Esc close
        </span>
        <button
          type="button"
          class="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
          onclick={() => palette.close()}
          aria-label="Close palette"
        >
          <X size={12} />
        </button>
      </div>

      <div bind:this={listEl} class="max-h-[60vh] overflow-y-auto py-1">
        {#if ranked.length === 0}
          <div class="px-3 py-6 text-center text-xs text-slate-600">
            {query.trim() ? 'No matches' : 'Nothing to show'}
          </div>
        {:else}
          {#each ranked as item, idx (item.id)}
            {@const Icon = item.icon}
            <button
              type="button"
              data-palette-idx={idx}
              class={[
                'flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition',
                idx === highlight
                  ? 'bg-blue-500/15 text-slate-100'
                  : 'text-slate-300 hover:bg-slate-800/60'
              ].join(' ')}
              onmouseenter={() => (highlight = idx)}
              onclick={() => runItem(item)}
            >
              {#if Icon}
                <Icon size={13} class="shrink-0 text-slate-500" />
              {/if}
              <div class="min-w-0 flex-1">
                <div class="truncate text-xs">{item.label}</div>
                {#if item.detail}
                  <div class="truncate font-mono text-[10px] text-slate-500">{item.detail}</div>
                {/if}
              </div>
              <span class="shrink-0 rounded border border-slate-700 bg-slate-800/60 px-1.5 py-px text-[9px] uppercase tracking-wider text-slate-400">
                {item.category}
              </span>
            </button>
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/if}
